import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import helmet from "helmet";
import multer from "multer";
import { parseCookie as parse, stringifySetCookie } from "cookie";
import {
  createHash,
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import {
  mkdirSync,
  existsSync,
  renameSync,
  unlinkSync,
  statSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { z, ZodError } from "zod";
import { openDatabase, type Database } from "./database.js";
import type { ObjectStorage } from "./cloud-storage.js";
import { videoDescriptor } from "./video-parts.js";
import { videoUploads } from "./video-uploads.js";
import { photoClocks, readPhotoClock } from "./photo-clock.js";
import { compareMedia, validCapturedAt } from "../shared/photo-clock.js";
import { inspectFile, thumbnail } from "./files.js";
import type { Media, Note, Settings, AlbumCustomization, Place, PlaceCandidate, Wish } from "../shared/types.js";
import { albumKey, albumTitle, albumNameKey } from "../shared/albums.js";
import { canonicalTags } from "../shared/media-labels.js";
import { placeInput, savedPlace, createPlaceResolver, PlaceLookupError, parseMapsUrl } from "./places.js";

const hash = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const today = () => new Date().toISOString().slice(0, 10);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !Number.isNaN(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v,
    "Fecha inválida",
  );
const mediaInput = z
  .object({
    title: z.string().trim().min(1).max(150),
    date,
    album: z.string().trim().max(80).default(""),
    tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
    artist: z.string().trim().max(100).default(""),
    favorite: z.boolean().default(false),
  })
  .strict();
const noteInput = z
  .object({
    type: z.enum(["quote", "letter"]),
    title: z.string().trim().min(1).max(150),
    body: z.string().trim().min(1).max(30000),
    author: z.string().trim().max(100).default(""),
    date,
    favorite: z.boolean().default(false),
  })
  .strict();
const settingsInput = z
  .object({
    names: z.string().trim().min(1).max(100),
    title: z.string().trim().min(1).max(80),
    since: z.union([date, z.literal("")]),
    coverId: z.union([z.string().uuid(), z.literal("")]).optional(),
    featuredId: z.union([z.string().uuid(), z.literal("")]).optional(),
  })
  .strict();
class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const albumInput = z.object({
  album: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(80),
  coverId: z.string().uuid().nullable(),
}).strict();
type MediaRow = Omit<Media, "tags" | "favorite"> & {
  filename: string;
  tags: string;
  favorite: number;
  storedBytes: number;
};
type NoteRow = Omit<Note, "favorite"> & { favorite: number };
const wishInput = z.object({
  owner: z.enum(["ailu", "tomy"]),
  title: z.string().trim().min(1).max(150),
  link: z.string().trim().max(2048).refine((value) => {
    if (!value) return true;
    if (!/^https?:\/\//i.test(value)) return false;
    const url = URL.parse(value);
    return !!url?.hostname && !url.username && !url.password;
  }),
  description: z.string().trim().max(500),
}).strict();
type WishPhoto = { id: string; filename: string; storedBytes: number };
type WishRow = Wish & {
  filename: string;
  storedBytes: number;
  photoRequestId?: string;
  retiredPhotos?: WishPhoto[];
};
function publicWish({ filename: _filename, storedBytes: _storedBytes, photoRequestId: _request, retiredPhotos: _retired, ...wish }: WishRow): Wish {
  return wish;
}
function publicMedia(row: MediaRow): Media {
  const { filename: _private, storedBytes: _storedBytes, ...rest } = row;
  return {
    ...rest,
    tags: JSON.parse(row.tags),
    favorite: Boolean(row.favorite),
  };
}
function publicNote(row: NoteRow): Note {
  return { ...row, favorite: Boolean(row.favorite) };
}
export interface AppOptions {
  dataDir: string;
  password: string;
  production?: boolean;
  origin?: string;
  trustProxy?: number;
  maxFileBytes?: number;
  maxVideoFileBytes?: number;
  maxStorageBytes?: number;
  databaseUrl?: string;
  databaseCa?: string;
  database?: Database;
  objectStorage?: ObjectStorage;
  placeResolver?: (query:string)=>Promise<PlaceCandidate[]>;
}
export async function createApp(options: AppOptions) {
  if (
    !options.password ||
    options.password.length < 10 ||
    options.password.length > 256
  )
    throw new Error("APP_PASSWORD debe tener entre 10 y 256 caracteres.");
  if (
    options.production &&
    (!options.origin || !options.origin.startsWith("https://"))
  )
    throw new Error("APP_ORIGIN debe ser la URL HTTPS en producción.");
  const dir = resolve(options.dataDir);
  const mediaDir = join(dir, "media"),
    tmpDir = join(dir, "tmp");
  mkdirSync(mediaDir, { recursive: true });
  mkdirSync(tmpDir, { recursive: true });
  const remote = Boolean(options.objectStorage);
  if (
    Boolean(options.databaseUrl || options.database) !== remote &&
    options.databaseUrl
  )
    throw new Error(
      "La base remota requiere almacenamiento de objetos privado.",
    );
  if (remote && !options.databaseUrl && !options.database)
    throw new Error("El almacenamiento remoto requiere base remota.");
  await options.objectStorage?.verify();
  const db =
    options.database ||
    (await openDatabase(dir, options.databaseUrl, options.databaseCa));
  let salt = (
    (await db.prepare("SELECT value FROM meta WHERE key='salt'").get()) as
      | { value: string }
      | undefined
  )?.value;
  if (!salt) {
    salt = randomBytes(32).toString("hex");
    await db.prepare("INSERT INTO meta VALUES (?,?)").run("salt", salt);
  }
  const passwordHash = await new Promise<Buffer>((res, rej) =>
    scryptCallback(
      options.password,
      salt!,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 },
      (err, key) => (err ? rej(err) : res(key)),
    ),
  );
  const version = hash(passwordHash);
  await db
    .prepare("DELETE FROM sessions WHERE expires < ? OR version != ?")
    .run(Date.now(), version);
  const maxFile = options.maxFileBytes ?? 200 * 1024 * 1024,
    maxVideoFile = options.maxVideoFileBytes ?? maxFile,
    maxStorage = options.maxStorageBytes ?? 1024 * 1024 * 1024;
  const journals = options.objectStorage ? videoUploads(db, options.objectStorage) : undefined;
  const clocks = photoClocks(db);
  await journals?.recover();
  const wishRows = async (): Promise<WishRow[]> => {
    const rows = await db.prepare("SELECT value FROM meta WHERE key LIKE 'wish:%'").all() as { value: string }[];
    return rows.map(({ value }) => JSON.parse(value) as WishRow);
  };
  const getWish = async (id: string): Promise<WishRow | undefined> => {
    const row = await db.prepare("SELECT value FROM meta WHERE key=?").get("wish:" + id) as { value: string } | undefined;
    return row ? JSON.parse(row.value) as WishRow : undefined;
  };
  const findWish = async (id: string) => {
    const wish = await getWish(id);
    if (!wish) throw new ApiError(404, "No encontramos este deseo.");
    return wish;
  };
  const updateWish = async (id: string, change: (current: WishRow) => WishRow) => {
    const key = "wish:" + id;
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await db.prepare("SELECT value FROM meta WHERE key=?").get(key) as { value: string } | undefined;
      if (!row) throw new ApiError(404, "No encontramos este deseo.");
      const next = change(JSON.parse(row.value) as WishRow);
      const updated = await db.prepare("UPDATE meta SET value=? WHERE key=? AND value=? RETURNING value")
        .get(JSON.stringify(next), key, row.value);
      if (updated) return next;
    }
    throw new ApiError(409, "El deseo cambió mientras guardabas. Volvé a intentar.");
  };
  const cleanRetiredWishPhotos = async (wish: WishRow) => {
    const retired = wish.retiredPhotos ?? [];
    if (!retired.length) return;
    const removed = new Set<string>();
    for (const photo of retired) {
      const keys = [photo.filename, photo.id + ".thumb.webp"];
      try {
        if (options.objectStorage) await options.objectStorage.remove(keys);
        else for (const key of keys) {
          const path = join(mediaDir, key);
          if (existsSync(path)) unlinkSync(path);
        }
        removed.add(photo.id);
      } catch {
        console.error("Foto anterior de Wishlist pendiente de limpieza.");
      }
    }
    if (removed.size) {
      await updateWish(wish.id, current => ({
        ...current, retiredPhotos: current.retiredPhotos?.filter(photo => !removed.has(photo.id)),
      })).catch(() => console.error("Cuota de Wishlist pendiente de conciliar."));
    }
  };
  const used = async (exclude?: string, wishes?: WishRow[]) =>
    Number(
      (
        (await db
          .prepare(
            "SELECT COALESCE(SUM(" +
              (remote ? "storedBytes" : "size") +
              "),0) AS bytes FROM media",
          )
          .get()) as {
          bytes: number;
        }
      ).bytes,
    ) + (await journals?.reserved(exclude) ?? 0) +
    (wishes ?? await wishRows()).reduce((sum, wish) => sum + wish.storedBytes +
      (wish.retiredPhotos ?? []).reduce((bytes, photo) => bytes + photo.storedBytes, 0), 0);
  const app = express();
  app.disable("x-powered-by");
  if (options.trustProxy) app.set("trust proxy", options.trustProxy);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          workerSrc: ["'self'", "blob:"],
          "img-src": ["'self'", "blob:", "data:", "https://tile.openstreetmap.org", ...(process.env.MAP_TILE_ORIGIN ? [new URL(process.env.MAP_TILE_ORIGIN).origin] : [])],
          "media-src": ["'self'", "blob:"],
        },
      },
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    }),
  );
  app.use("/api", async (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "128kb" }));
  app.use("/api", async (req, _res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      if (req.get("X-Requested-With") !== "NuestroRincon")
        return next(new ApiError(403, "Solicitud no permitida."));
      const origin = req.get("Origin");
      if (origin) {
        const expected =
          options.origin || req.protocol + "://" + req.get("host");
        if (origin !== expected)
          return next(new ApiError(403, "Origen no permitido."));
      }
    }
    next();
  });
  const tokenOf = (req: Request) => parse(req.headers.cookie || "").rincon;
  const authenticated = async (req: Request) => {
    const token = tokenOf(req);
    return (
      token &&
      token.length <= 128 &&
      Boolean(
        await db
          .prepare(
            "SELECT token FROM sessions WHERE token=? AND expires>? AND version=?",
          )
          .get(hash(token), Date.now(), version),
      )
    );
  };
  const auth = async (req: Request, _res: Response, next: NextFunction) =>
    (await authenticated(req))
      ? next()
      : next(new ApiError(401, "Ingresá para abrir nuestro rincón."));
  app.get("/api/health", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await db.prepare("SELECT 1 AS ready").get();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  app.get("/api/session", async (req, res) =>
    res.json({ authenticated: Boolean(await authenticated(req)) }),
  );
  const attempts = new Map<string, { count: number; until: number }>();
  let hashing = false;
  app.post("/api/login", async (req, res) => {
    const ip = req.ip || "unknown",
      now = Date.now();
    for (const [key, val] of attempts)
      if (val.until < now) attempts.delete(key);
    const previous = attempts.get(ip);
    if (previous && previous.count >= 8)
      throw new ApiError(
        429,
        "Demasiados intentos. Volvé a probar en 15 minutos.",
      );
    attempts.set(ip, {
      count: (previous?.count || 0) + 1,
      until: previous?.until || now + 15 * 60_000,
    });
    const input = z
      .object({ password: z.string().min(1).max(256) })
      .parse(req.body);
    if (hashing)
      throw new ApiError(
        429,
        "Estamos verificando otro acceso. Volvé a intentar en unos segundos.",
      );
    hashing = true;
    let candidate: Buffer;
    try {
      candidate = await new Promise<Buffer>((res, rej) =>
        scryptCallback(
          input.password,
          salt!,
          64,
          { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 },
          (err, key) => (err ? rej(err) : res(key)),
        ),
      );
    } finally {
      hashing = false;
    }
    if (!timingSafeEqual(candidate, passwordHash))
      throw new ApiError(401, "La contraseña no coincide. Probá de nuevo.");
    attempts.delete(ip);
    const old = tokenOf(req);
    if (old)
      await db.prepare("DELETE FROM sessions WHERE token=?").run(hash(old));
    await db.prepare("DELETE FROM sessions WHERE expires < ?").run(now);
    const token = randomBytes(32).toString("hex");
    await db
      .prepare("INSERT INTO sessions VALUES (?,?,?)")
      .run(hash(token), now + 7 * 86400_000, version);
    res.setHeader(
      "Set-Cookie",
      stringifySetCookie({
        name: "rincon",
        value: token,
        httpOnly: true,
        sameSite: "strict",
        secure: Boolean(options.production),
        path: "/",
        maxAge: 7 * 86400,
      }),
    );
    res.json({ authenticated: true });
  });
  app.post("/api/logout", auth, async (req, res) => {
    await db
      .prepare("DELETE FROM sessions WHERE token=?")
      .run(hash(tokenOf(req)!));
    res.setHeader(
      "Set-Cookie",
      stringifySetCookie({
        name: "rincon",
        value: "",
        httpOnly: true,
        sameSite: "strict",
        secure: Boolean(options.production),
        path: "/",
        maxAge: 0,
      }),
    );
    res.status(204).end();
  });
  app.use("/api", auth);
  const getSettings = async (): Promise<Settings> => {
    const row = (await db
      .prepare("SELECT value FROM meta WHERE key='settings'")
      .get()) as { value: string } | undefined;
    return row
      ? JSON.parse(row.value)
      : { names: "Ailu y Tomy", title: "Nuestro rincón", since: "" };
  };
  const mediaRows = async () =>
    (await clocks.list((
      (await db
        .prepare("SELECT * FROM media ORDER BY date DESC, createdAt DESC")
        .all()) as unknown as MediaRow[]
    ).map(publicMedia))).sort((a,b) => compareMedia(a,b));
  const noteRows = async () =>
    (
      (await db
        .prepare("SELECT * FROM notes ORDER BY date DESC, createdAt DESC")
        .all()) as unknown as NoteRow[]
    ).map(publicNote);
  const getAlbums = async (): Promise<AlbumCustomization[]> => {
    const rows = await db.prepare("SELECT value FROM meta WHERE key LIKE 'album:%'").all() as { value: string }[];
    return rows.flatMap((row) => {
      try {
        const parsed = albumInput.safeParse(JSON.parse(row.value));
        return parsed.success ? [parsed.data] : [];
      } catch { return []; }
    });
  };
  const getMediaLabels = async () => {
    const rows = await db.prepare("SELECT album,tags FROM media ORDER BY createdAt ASC,id ASC").all() as {album: string; tags: string}[];
    return { albums: rows.map(row => row.album), tags: rows.flatMap(row => JSON.parse(row.tags) as string[]) };
  };
  const getPlaces = async ():Promise<Place[]> => {
    const rows=await db.prepare("SELECT value FROM meta WHERE key LIKE 'place:%'").all() as {value:string}[];
    const photos=new Set((await db.prepare("SELECT * FROM media").all() as unknown as MediaRow[]).filter(row=>row.kind==="photo").map(row=>row.id));
    return rows.flatMap(row=>{try{const parsed=savedPlace.safeParse(JSON.parse(row.value));if(!parsed.success)return [];const place=parsed.data;if(place.photoId&&!photos.has(place.photoId))place.photoId=null;return [place];}catch{return [];}});
  };
  const validatePlacePhoto=async(photoId:string|null|undefined)=>{
    if(!photoId)return;
    const photo=await db.prepare("SELECT * FROM media WHERE id=?").get(photoId) as unknown as MediaRow|undefined;
    if(!photo||photo.kind!=="photo")throw new ApiError(400,"La foto del lugar no está disponible. Elegí otra foto.");
  };
  const resolvePlace=options.placeResolver||createPlaceResolver({origin:options.origin});
  app.post("/api/places/resolve",async(req,res)=>{
    const {query}=z.object({query:z.string().trim().min(3).max(2048)}).strict().parse(req.body);
    try{parseMapsUrl(query);res.json({results:await resolvePlace(query)});}catch(error){
      if(error instanceof PlaceLookupError)throw new ApiError(error.status,error.message);
      throw new ApiError(502,"No pudimos buscar ese lugar. Volvé a intentar.");
    }
  });
  app.post("/api/places",async(req,res)=>{
    const input=placeInput.parse(req.body),now=new Date().toISOString();
    await validatePlacePhoto(input.photoId);
    const place:Place={...input,id:randomUUID(),createdAt:now,updatedAt:now};
    await db.prepare("INSERT INTO meta (key,value) VALUES (?,?)").run("place:"+place.id,JSON.stringify(place));
    res.status(201).json(place);
  });
  app.patch("/api/places/:id",async(req,res)=>{
    const id=z.string().uuid().parse(req.params.id),input=placeInput.parse(req.body);
    const row=await db.prepare("SELECT value FROM meta WHERE key=?").get("place:"+id) as {value:string}|undefined;
    if(!row)throw new ApiError(404,"No encontramos este lugar. Recargá el mapa.");
    const previous=savedPlace.parse(JSON.parse(row.value));
    if(input.photoId!==undefined)await validatePlacePhoto(input.photoId);
    const place:Place={...previous,...input,id,createdAt:previous.createdAt,updatedAt:new Date().toISOString()};
    await db.prepare("UPDATE meta SET value=? WHERE key=?").run(JSON.stringify(place),"place:"+id);
    res.json(place);
  });
  app.delete("/api/places/:id",async(req,res)=>{
    const id=z.string().uuid().parse(req.params.id);
    if(!await db.prepare("SELECT value FROM meta WHERE key=?").get("place:"+id))throw new ApiError(404,"No encontramos este lugar.");
    await db.prepare("DELETE FROM meta WHERE key=?").run("place:"+id);
    res.status(204).end();
  });
  app.get("/api/library", async (_req, res) => {
    const wishes = await wishRows();
    const occupied = await used(undefined, wishes);
    res.json({
      media: await mediaRows(),
      notes: await noteRows(),
      settings: await getSettings(),
      albums: await getAlbums(),
      places: await getPlaces(),
      wishlist: wishes.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).map(publicWish),
      storage: { used: occupied, limit: maxStorage, maxFile, maxVideoFile, available: Math.max(0, maxStorage - occupied), reserved: await journals?.reserved() ?? 0 },
    });
  });
  app.patch("/api/wishlist/:id", async (req, res) => {
    const id = z.string().uuid().parse(req.params.id);
    const changes = z.union([
      z.object({ purchased: z.boolean() }).strict(),
      wishInput.omit({ owner: true }),
    ]).parse(req.body);
    const wish = await updateWish(id, current => ({ ...current, ...changes }));
    res.json(publicWish(wish));
  });
  app.patch("/api/albums", async (req, res) => {
    const input = albumInput.parse(req.body);
    const items = (await mediaRows()).filter((item) => item.kind !== "audio");
    if (!items.some((item) => item.album === input.album))
      throw new ApiError(404, "No encontramos este álbum. Recargá la página.");
    if (input.coverId && !items.some((item) => item.id === input.coverId && item.album === input.album && item.kind === "photo"))
      throw new ApiError(400, "Elegí una foto que pertenezca a este álbum.");
    const preferences = await getAlbums();
    const conflict = items.some((item) => item.album && item.album !== input.album &&
      [item.album, albumTitle(item.album, preferences)].some((name) => albumNameKey(name) === albumNameKey(input.title))) ||
      preferences.some((entry) => entry.album !== input.album && [entry.album, entry.title].some((name) => albumNameKey(name) === albumNameKey(input.title)));
    if (conflict) throw new ApiError(409, "Ya hay otro álbum con ese nombre. Elegí uno diferente.");
    await db.prepare("INSERT INTO meta (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
      .run("album:" + encodeURIComponent(input.album), JSON.stringify(input));
    res.json(input);
  });
  app.get("/api/settings", async (_req, res) => res.json(await getSettings()));
  app.patch("/api/settings", async (req, res) => {
    const settings = settingsInput.parse(req.body);
    await db
      .prepare(
        "INSERT INTO meta VALUES ('settings',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      )
      .run(JSON.stringify(settings));
    res.json(settings);
  });
  app.get("/api/media", async (_req, res) => res.json(await mediaRows()));
  const upload = (fileSize: number) => multer({
    dest: tmpDir,
    limits: {
      fileSize,
      files: 1,
      fields: 8,
      parts: 9,
      fieldSize: 4096,
    },
  }).single("file");
  let uploadTail = Promise.resolve();
  const uploadAsset = (kind: "media" | "wish" | "wish-photo") => async (req: Request, res: Response) => {
    const forWish = kind !== "media";
    if (!req.file) throw new ApiError(400, "Elegí un archivo.");
    const tempPath = req.file.path;
    let target = "",
      thumb = "";
    const uploadedKeys: string[] = [];
    let committed = false;
    let reservedId = "";
    let clockSaved = false;
    let pendingId = "", pendingFilename = "", insertAttempted = false;
    let releaseUpload!: () => void;
    const previousUpload = uploadTail;
    uploadTail = new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });
    await previousUpload;
    try {
      const suppliedId = req.get("X-Upload-Id");
      if (
        suppliedId &&
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
          suppliedId,
        )
      )
        throw new ApiError(400, "Identificador de subida inválido.");
      const uploadId = suppliedId || randomUUID();
      const editingId = kind === "wish-photo" ? z.string().uuid().parse(req.params.id) : undefined;
      const previousWish = editingId ? await findWish(editingId) : undefined;
      if (previousWish?.photoRequestId === uploadId) {
        await cleanRetiredWishPhotos(previousWish);
        res.json(publicWish(previousWish));
        return;
      }
      const existing = !editingId && await db
        .prepare("SELECT * FROM media WHERE id=?")
        .get(uploadId);
      const existingWish = !editingId && await getWish(uploadId);
      if ((forWish && existing) || (!forWish && existingWish))
        throw new ApiError(409, "Este identificador corresponde a otra subida.");
      if (existingWish) {
        res.status(200).json(publicWish(existingWish));
        return;
      }
      if (existing) {
        res.status(200).json(await clocks.enrich(publicMedia(existing as unknown as MediaRow)));
        return;
      }
      const photoEdit = previousWish ? wishInput.omit({ owner: true }).extend({ expectedPhotoId: z.string().uuid() }).parse(req.body) : undefined;
      if (previousWish && photoEdit?.expectedPhotoId !== (previousWish.photoId ?? previousWish.id))
        throw new ApiError(409, "La foto cambió. Volvé a abrir el deseo para editarla.");
      if (previousWish) await cleanRetiredWishPhotos(previousWish);
      const labels = forWish ? undefined : await getMediaLabels();
      const details = forWish
        ? { wish: previousWish ? undefined : wishInput.parse(req.body) }
        : { media: mediaInput.parse({
            title: req.body.title || req.file.originalname.replace(/\.[^.]+$/, "").slice(0, 150),
            date: req.body.date || today(),
            album: albumKey(z.string().max(80).parse(req.body.album || ""), await getAlbums(), labels?.albums),
            tags: req.body.tags ? JSON.parse(req.body.tags) : [],
            artist: req.body.artist || "",
          }) };
      let detected;
      try {
        detected = await inspectFile(tempPath, req.file.originalname);
      } catch {
        throw new ApiError(
          400,
          "No pudimos leer ese formato. Usá una foto, video o audio compatible.",
        );
      }
      if (forWish && detected.kind !== "photo")
        throw new ApiError(400, "Elegí una foto para tu Wishlist.");
      if (req.file.size > (detected.kind === "video" ? maxVideoFile : maxFile))
        throw new ApiError(413, detected.kind === "video" ? "Este video supera el límite permitido." : "Las fotos y canciones tienen un límite de " + (maxFile / 1024 / 1024).toFixed(1) + " MB.");
      const capturedAt = !forWish && detected.kind === "photo"
        ? await readPhotoClock(tempPath) ?? (validCapturedAt(req.body.capturedAt) ? req.body.capturedAt : null)
        : null;
      if ((await used(forWish ? undefined : uploadId)) + req.file.size > maxStorage)
        throw new ApiError(
          413,
          "El espacio está lleno. Borrá algún archivo o ampliá el almacenamiento.",
        );
      const id = editingId ? randomUUID() : uploadId,
        filename = remote && detected.kind === "video" && req.file.size > 50_000_000
          ? videoDescriptor(id + "." + detected.ext, req.file.size)
          : id + "." + detected.ext;
      pendingId = editingId ?? id;
      pendingFilename = filename;
      if (filename.includes(".parts-v1-")) {
        if (!await journals!.reserve(id, filename)) throw new ApiError(409, "Esta subida todavía se está guardando. Intentá nuevamente en unos minutos.");
        reservedId = id;
      }
      if (detected.kind === "photo") {
        thumb = join(mediaDir, id + ".thumb.webp");
        try {
          await thumbnail(tempPath, mediaDir, id);
        } catch {
          throw new ApiError(
            400,
            "La imagen está dañada o es demasiado grande para procesarla.",
          );
        }
      }
      const storedBytes =
        req.file.size + ((remote || forWish) && thumb ? statSync(thumb).size : 0);
      if ((await used(reservedId)) + storedBytes > maxStorage)
        throw new ApiError(413, "El espacio está lleno.");
      if (options.objectStorage) {
        uploadedKeys.push(filename);
        await options.objectStorage.put(filename, tempPath, detected.mime);
        if (thumb) {
          uploadedKeys.push(id + ".thumb.webp");
          await options.objectStorage.put(
            id + ".thumb.webp",
            thumb,
            "image/webp",
          );
        }
      } else {
        target = join(mediaDir, filename);
        renameSync(tempPath, target);
      }
      if (capturedAt) {
        clockSaved = true;
        await clocks.save(id, capturedAt);
      }
      insertAttempted = true;
      if (editingId && photoEdit) {
        const { expectedPhotoId, ...changes } = photoEdit;
        const wish = await updateWish(editingId, current => {
          const oldId = current.photoId ?? current.id;
          if (oldId !== expectedPhotoId)
            throw new ApiError(409, "La foto cambió. Volvé a abrir el deseo para editarla.");
          return {
            ...current, ...changes, photoId: id, photoRequestId: uploadId, filename,
            mime: detected.mime, size: req.file!.size, storedBytes,
            retiredPhotos: [...(current.retiredPhotos ?? []), {
              id: oldId, filename: current.filename, storedBytes: current.storedBytes,
            }],
          };
        });
        committed = true;
        target = "";
        if (!remote) thumb = "";
        await cleanRetiredWishPhotos(wish);
        res.json(publicWish(wish));
        return;
      }
      if (details.wish) {
        const wish: WishRow = {
          ...details.wish, id, filename, mime: detected.mime, size: req.file.size,
          storedBytes, purchased: false, createdAt: new Date().toISOString(),
        };
        await db.prepare("INSERT INTO meta (key,value) VALUES (?,?)").run("wish:" + id, JSON.stringify(wish));
        committed = true;
        target = "";
        if (!remote) thumb = "";
        res.status(201).json(publicWish(wish));
        return;
      }
      if (!details.media) throw new Error("Metadatos de archivo ausentes.");
      const input = details.media;
      await db
        .prepare(
          "INSERT INTO media (id,kind,filename,mime,size,title,date,album,tags,artist,createdAt,storedBytes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        )
        .run(
          id,
          detected.kind,
          filename,
          detected.mime,
          req.file.size,
          input.title,
          input.date,
          input.album,
          JSON.stringify(canonicalTags(input.tags, labels?.tags ?? [])),
          input.artist,
          new Date().toISOString(),
          storedBytes,
        );
      committed = true;
      if (reservedId) await journals!.forget(reservedId).catch(() => console.error("Reserva confirmada pendiente de limpieza."));
      target = "";
      if (!remote) thumb = ""; // local originals and thumbnails are persistent
      res
        .status(201)
        .json(
          await clocks.enrich(publicMedia(
            (await db
              .prepare("SELECT * FROM media WHERE id=?")
              .get(id)) as unknown as MediaRow,
          )),
        );
    } finally {
      try {
        if (!committed && insertAttempted && options.objectStorage) {
          // A lost database response can still mean the original was committed.
          // Keep its objects until the confirmation can be checked safely.
          try {
            const confirmed = forWish
              ? await getWish(pendingId)
              : await db.prepare("SELECT filename FROM media WHERE id=?").get(pendingId) as { filename: string } | undefined;
            committed = confirmed?.filename === pendingFilename;
          } catch {
            committed = true;
            console.error("Confirmación de subida pendiente; se conservan sus archivos.");
          }
        }
        if (!committed && options.objectStorage && uploadedKeys.length) {
          try {
            await options.objectStorage.remove(uploadedKeys);
            if (reservedId) await journals!.forget(reservedId);
          } catch {
            console.error(
              "No se pudieron limpiar objetos de una subida fallida; revisar huérfanos en Storage.",
            );
          }
        }
        if (!committed && reservedId && !uploadedKeys.length) await journals!.forget(reservedId);
        if (!committed && clockSaved) await clocks.remove(pendingId).catch(() => console.error("Hora de una subida fallida pendiente de limpieza."));
        for (const path of [tempPath, target, thumb])
          if (path && existsSync(path)) unlinkSync(path);
      } finally {
        releaseUpload();
      }
    }
  };
  app.post("/api/media", upload(Math.max(maxFile, maxVideoFile)), uploadAsset("media"));
  app.post("/api/wishlist", upload(maxFile), uploadAsset("wish"));
  app.post("/api/wishlist/:id/photo", upload(maxFile), uploadAsset("wish-photo"));
  const findMedia = async (id: string) => {
    const row = (await db
      .prepare("SELECT * FROM media WHERE id=?")
      .get(id)) as unknown as MediaRow | undefined;
    if (!row) throw new ApiError(404, "Este recuerdo ya no está.");
    return row;
  };
  app.patch("/api/media/:id", async (req, res) => {
    const row = await findMedia(String(req.params.id));
    const current = publicMedia(row);
    const { title, date, album, tags, favorite, artist } = current;
    const labels = req.body.album !== undefined || req.body.tags !== undefined ? await getMediaLabels() : undefined;
    const input = mediaInput.parse({
      title,
      date,
      album,
      tags,
      favorite,
      artist,
      ...req.body,
      ...(req.body.album !== undefined ? { album: albumKey(z.string().max(80).parse(req.body.album), await getAlbums(), labels?.albums) } : {}),
    });
    await db
      .prepare(
        "UPDATE media SET title=?,date=?,album=?,tags=?,favorite=?,artist=? WHERE id=?",
      )
      .run(
        input.title,
        input.date,
        input.album,
        JSON.stringify(req.body.tags === undefined || JSON.stringify(input.tags) === JSON.stringify(tags)
          ? tags : canonicalTags(input.tags, labels?.tags ?? [], tags)),
        Number(input.favorite),
        input.artist,
        row.id,
      );
    res.json(await clocks.enrich(publicMedia(await findMedia(row.id))));
  });
  app.delete("/api/media/:id", async (req, res) => {
    const row = await findMedia(String(req.params.id));
    if (options.objectStorage)
      await options.objectStorage.remove([
        row.filename,
        ...(row.kind === "photo" ? [row.id + ".thumb.webp"] : []),
      ]);
    for (const path of [
      join(mediaDir, row.filename),
      join(mediaDir, row.id + ".thumb.webp"),
    ])
      if (existsSync(path)) unlinkSync(path);
    await db.prepare("DELETE FROM media WHERE id=?").run(row.id);
    await clocks.remove(row.id);
    res.status(204).end();
  });
  const serveFile = async (
    req: Request, res: Response, next: NextFunction,
    row: {id:string; filename:string; mime:string}, isThumb: boolean,
  ) => {
    res.set("Content-Type", isThumb ? "image/webp" : row.mime);
    res.set("Content-Disposition", "inline");
    if (options.objectStorage) {
      await options.objectStorage.serve(
        isThumb ? row.id + ".thumb.webp" : row.filename,
        req,
        res,
      );
      return;
    }
    const path = join(
      mediaDir,
      isThumb ? row.id + ".thumb.webp" : row.filename,
    );
    if (!existsSync(path))
      throw new ApiError(
        404,
        "No encontramos el archivo. Revisá el respaldo del servidor.",
      );
    res.set("Content-Type", isThumb ? "image/webp" : row.mime);
    res.set("Content-Disposition", "inline");
    res.sendFile(path, { cacheControl: false }, (err) => {
      if (err && !res.headersSent) next(err);
    });
  };
  app.get("/api/files/:id", async (req, res, next) => {
    const row = await findMedia(String(req.params.id));
    await serveFile(req, res, next, row, req.query.thumb === "1" && row.kind === "photo");
  });
  app.get("/api/wishlist/:id/photo", async (req, res, next) => {
    const wish = await findWish(z.string().uuid().parse(req.params.id));
    await serveFile(req, res, next, { ...wish, id: wish.photoId ?? wish.id }, req.query.thumb === "1");
  });
  app.get("/api/notes", async (_req, res) => res.json(await noteRows()));
  const findNote = async (id: string) => {
    const row = (await db
      .prepare("SELECT * FROM notes WHERE id=?")
      .get(id)) as unknown as NoteRow | undefined;
    if (!row) throw new ApiError(404, "Este escrito ya no está.");
    return row;
  };
  app.post("/api/notes", async (req, res) => {
    const input = noteInput.parse(req.body),
      id = randomUUID();
    await db
      .prepare("INSERT INTO notes VALUES (?,?,?,?,?,?,?,?)")
      .run(
        id,
        input.type,
        input.title,
        input.body,
        input.author,
        input.date,
        Number(input.favorite),
        new Date().toISOString(),
      );
    res.status(201).json(publicNote(await findNote(id)));
  });
  app.patch("/api/notes/:id", async (req, res) => {
    const row = await findNote(String(req.params.id));
    const { type, title, body, author, date, favorite } = publicNote(row);
    const input = noteInput.parse({
      type,
      title,
      body,
      author,
      date,
      favorite,
      ...req.body,
    });
    await db
      .prepare(
        "UPDATE notes SET type=?,title=?,body=?,author=?,date=?,favorite=? WHERE id=?",
      )
      .run(
        input.type,
        input.title,
        input.body,
        input.author,
        input.date,
        Number(input.favorite),
        row.id,
      );
    res.json(publicNote(await findNote(row.id)));
  });
  app.delete("/api/notes/:id", async (req, res) => {
    const row = await findNote(String(req.params.id));
    await db.prepare("DELETE FROM notes WHERE id=?").run(row.id);
    res.status(204).end();
  });
  app.use("/api", async (_req, _res, next) =>
    next(new ApiError(404, "Ruta no encontrada.")),
  );
  const dist = resolve("dist");
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get("/{*path}", async (_req, res) =>
      res.sendFile(join(dist, "index.html")),
    );
  }
  app.use(
    (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      if (res.headersSent) {
        _next(error);
        return;
      }
      if (
        typeof error === "object" &&
        error !== null &&
        "status" in error &&
        error.status === 416
      ) {
        res.status(416).json({ error: "Rango del archivo inválido." });
        return;
      }
      if (error instanceof ApiError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      if (error instanceof ZodError || error instanceof SyntaxError) {
        res.status(400).json({
          error:
            "Revisá los campos: hay datos vacíos, inválidos o demasiado largos.",
        });
        return;
      }
      if (error instanceof multer.MulterError) {
        res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
          error:
            error.code === "LIMIT_FILE_SIZE"
              ? "El archivo supera el tamaño permitido."
              : "Subí un solo archivo por vez, con los campos indicados.",
        });
        return;
      }
      console.error(
        "Error de servidor:",
        error instanceof Error ? error.message : "unknown",
      );
      res
        .status(500)
        .json({ error: "No pudimos guardar el cambio. Intentá otra vez." });
    },
  );
  let closed = false;
  return {
    app,
    db,
    close: () => {
      if (!closed) {
        closed = true;
        return db.close();
      }
    },
  };
}

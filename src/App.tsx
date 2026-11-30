import { cloudEnabled, storageReady } from "./cloud/config";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Heart,
  Images,
  Music2,
  Mail,
  Plus,
  Settings2,
  LogOut,
  Sparkles,
  LockKeyhole,
  ArrowRight,
  Cloud,
  LoaderCircle,
  MapPin,
  Gift,
} from "lucide-react";
import type { Library, Media, Note, Settings } from "../shared/types";
import { api, bytes, today } from "./lib";
import { PendingUploads } from "./components/PendingUploads";
import { StorageSummary } from "./components/StorageSummary";
import { availableBytes } from "../shared/storage";
import { memoryAlbumNames } from "../shared/albums";
import { MemoryHome } from "./components/MemoryHome";
import { Gallery } from "./components/Gallery";
import { UploadDialog } from "./components/UploadDialog";
import { Music } from "./components/Music";
import { Player } from "./components/Player";
import { Notes } from "./components/Notes";
import { NoteDialog } from "./components/NoteDialog";
import { Dialog } from "./components/Dialog";
import { clearUploads, discardPendingUploads } from "./upload-queue";
import { BackupDialog } from "./components/BackupDialog";
import { Wishlist } from "./components/Wishlist";
const PlacesMap = lazy(() => import("./components/PlacesMap"));
type Page = "memories" | "music" | "words" | "map" | "wishlist";
export default function App() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [library, setLibrary] = useState<Library | null>(null);
  const [calendarToday, setCalendarToday] = useState(today);
  const [requestedMemory, setRequestedMemory] = useState<
    { id: string; nonce: number } | undefined
  >();
  const openMemory = (id: string) => {
    setPage("memories");
    setRequestedMemory({ id, nonce: Date.now() });
  };
  useEffect(() => {
    const update = () => setCalendarToday(today());
    const timer = setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const [page, setPage] = useState<Page>("memories");
  const [error, setError] = useState(""),
    [toast, setToast] = useState("");
  const [uploadType, setUploadType] = useState<"memories" | "music" | null>(
    null,
  );
  const [uploadAlbum, setUploadAlbum] = useState("");
  const openUpload = (type: "memories" | "music", album = "") => {
    setUploadAlbum(album);
    setUploadType(type);
  };
  const [noteEdit, setNoteEdit] = useState<Note | "new" | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState<string | null>(null);
  const [playRequest, setPlayRequest] = useState(0);
  const musicStarted = useRef(false);
  useEffect(() => {
    if (!authenticated) {
      musicStarted.current = false;
      return;
    }
    if (!library || musicStarted.current) return;
    musicStarted.current = true;
    const songs = library.media.filter((item) => item.kind === "audio");
    if (songs.length) {
      setSelectedTrack(songs[Math.floor(Math.random() * songs.length)].id);
    }
  }, [authenticated, library]);
  const refresh = useCallback(async () => {
    const data = await api<Library>("/library");
    setLibrary(data);
  }, []);
  const notify = (message: string) => {
    setToast(message);
  };
  useEffect(() => {
    api<{ authenticated: boolean }>("/session")
      .then((v) => setAuthenticated(v.authenticated))
      .catch((e) => {
        setError(e.message);
        setAuthenticated(false);
      });
  }, []);
  useEffect(() => {
    if (authenticated) refresh().catch((e) => setError(e.message));
  }, [authenticated, refresh]);
  useEffect(() => {
    const handler = () => {
      void clearUploads().catch(() => {});
      setAuthenticated(false);
      setLibrary(null);
      setSelectedTrack(null);
      setUploadType(null);
      setNoteEdit(null);
      setSettingsOpen(false);
      setBackupOpen(false);
      setError("La sesión terminó. Volvé a ingresar.");
    };
    window.addEventListener("session-expired", handler);
    return () => window.removeEventListener("session-expired", handler);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  const changed = async (message: string) => {
    try {
      await refresh();
    } catch (e) {
      setError(
        "El cambio se guardó, pero no pudimos actualizar la vista. Recargá la página cuando vuelva la conexión. " +
          (e as Error).message,
      );
    }
    notify(message);
  };
  const tracks = library?.media.filter((m) => m.kind === "audio") || [];
  useEffect(() => {
    document.title = library?.settings.title || "Nuestro rincón";
  }, [library?.settings.title]);
  const onPlay = (track: Media) => {
    setSelectedTrack(track.id);
    setPlayRequest((n) => n + 1);
  };
  if (authenticated === null)
    return (
      <div className="loading-screen">
        <Heart className="brand-heart" />
        <p>Abriendo nuestro rincón…</p>
      </div>
    );
  if (!authenticated)
    return (
      <Login
        initialError={error}
        onLogin={() => {
          setError("");
          setAuthenticated(true);
        }}
      />
    );
  return (
    <div className={"app-shell " + (selectedTrack ? "has-player" : "")}>
      <header className="topbar">
        <a
          href="#recuerdos"
          className="brand"
          onClick={() => setPage("memories")}
        >
          <span className="brand-mark">
            <Heart size={20} />
          </span>
          <span>
            {library?.settings.title || "nuestro rincón"}
            <small>un poquito de nosotros</small>
          </span>
        </a>
        <div className="top-actions">
          <span className="private-label">
            <LockKeyhole size={13} /> Sólo nosotros
          </span>
          <button
            className="icon-button"
            aria-label="Personalizar nuestro rincón"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 size={20} />
          </button>
          <button
            className="icon-button"
            aria-label="Cerrar sesión"
            onClick={async () => {
              try {
                const cleaned = await discardPendingUploads();
                await api("/logout", "POST");
                if (!cleaned)
                  setError(
                    "La sesión se cerró. No pudimos liberar todo el espacio de las subidas pendientes; revisá el almacenamiento cuando vuelva la conexión.",
                  );
                setAuthenticated(false);
                setLibrary(null);
                setSelectedTrack(null);
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <LogOut size={19} />
          </button>
        </div>
      </header>
      <main id="contenido">
        {cloudEnabled && !storageReady && (
          <p className="error-banner" role="status">
            Estamos preparando el álbum online. Ya podés guardar cartas y
            personalizar nuestro rincón; las fotos y canciones estarán
            disponibles al terminar la configuración.
          </p>
        )}
        {error && (
          <div role="alert" className="error-banner">
            <span>{error}</span>
            <button onClick={() => setError("")}>Cerrar</button>
          </div>
        )}
        {!library ? (
          <div className="loading-screen">
            <LoaderCircle className="spin" />
            <p>Cargando nuestros recuerdos…</p>
            <button
              className="button secondary"
              onClick={() => refresh().catch((e) => setError(e.message))}
            >
              Volver a intentar
            </button>
          </div>
        ) : (
          <>
            <StorageSummary storage={library.storage} />
            <PendingUploads
              revision={uploadType || "closed"}
              onResume={openUpload}
            />
            {page === "wishlist" ? (
              <Wishlist wishes={library.wishlist ?? []} maxFile={library.storage.maxFile} onChanged={changed} />
            ) : page === "map" ? (
              <Suspense fallback={<div className="loading-screen"><LoaderCircle className="spin"/><p>Abriendo nuestro mapa…</p></div>}>
                <PlacesMap places={library.places || []} storage={{maxFile:library.storage.maxFile,available:library.storage.available??Math.max(0,library.storage.limit-library.storage.used)}} onChanged={changed}/>
              </Suspense>
            ) : (<>
            {page === "memories" ? (
              <MemoryHome
                items={library.media.filter((m) => m.kind !== "audio")}
                settings={library.settings}
                today={calendarToday}
                onOpen={openMemory}
                onPersonalize={() => setSettingsOpen(true)}
              />
            ) : (
              <section className={"intro intro-" + page}>
                <div>
                  <span className="eyebrow">
                    <Sparkles size={14} /> {library.settings.names}
                  </span>
                  <h1>
                    {page === "music" ? (
                      <>
                        Hay canciones
                        <br />
                        <em>que suenan a Ailu.</em>
                      </>
                    ) : (
                      <>
                        Lo que sentimos,
                        <br />
                        <em>en palabras.</em>
                      </>
                    )}
                  </h1>
                  <p>
                    {page === "music"
                      ? "La banda sonora de nuestra historia. Dale play a un recuerdo."
                      : "Cartas para leer despacito y frases para guardar cerquita."}
                  </p>
                </div>
                <div className="intro-art" aria-hidden="true">
                  <div className="paper sky">
                    <Cloud />
                    <span>Ailu</span>
                  </div>
                  <div className="paper blush">
                    <Heart />
                    <span>Tomy</span>
                  </div>
                  <span className="art-spark">✧</span>
                </div>
              </section>
            )}
            <div className="section-heading">
              <div>
                <span className="eyebrow">
                  {page === "memories"
                    ? "Nuestro pequeño álbum"
                    : page === "music"
                      ? "En repeat, con Ailu"
                      : "De Tomy, para Ailu"}
                </span>
                <h2>
                  {page === "memories"
                    ? "Nuestros momentos"
                    : page === "music"
                      ? "Nuestra música"
                      : "Frases y cartas"}{" "}
                  <span className="count">
                    {page === "memories"
                      ? library.media.filter((m) => m.kind !== "audio").length
                      : page === "music"
                        ? tracks.length
                        : library.notes.length}
                  </span>
                </h2>
              </div>
              <button
                className="button primary add-button"
                onClick={() =>
                  page === "words" ? setNoteEdit("new") : openUpload(page)
                }
              >
                <Plus size={18} />
                <span>
                  {page === "words"
                    ? "Escribir"
                    : page === "music"
                      ? "Subir canción"
                      : "Subir recuerdos"}
                </span>
              </button>
            </div>
            {page === "memories" && (
              <Gallery
                preferences={library.albums}
                items={library.media.filter((m) => m.kind !== "audio")}
                requestedMemory={requestedMemory}
                calendarToday={calendarToday}
                onUpload={(album) => openUpload("memories", album)}
                onChanged={changed}
                onError={setError}
              />
            )}
            {page === "music" && (
              <Music
                tracks={tracks}
                selectedId={selectedTrack}
                onPlay={onPlay}
                onUpload={() => openUpload("music")}
                onChanged={changed}
                onError={setError}
              />
            )}
            {page === "words" && (
              <Notes
                notes={library.notes}
                onNew={() => setNoteEdit("new")}
                onEdit={setNoteEdit}
                onChanged={changed}
                onError={setError}
              />
            )}
            </>)}
            <footer className="page-footer">
              <Heart size={12} />
              <span>
                {library.settings.since
                  ? "Juntos desde " +
                    new Date(
                      library.settings.since + "T12:00:00",
                    ).toLocaleDateString("es-AR")
                  : "Hecho de pequeños momentos, guardado con amor."}
              </span>
              <small>
                {bytes(availableBytes(library.storage))} disponibles · {bytes(library.storage.used)} de {bytes(library.storage.limit)}
              </small>
            </footer>
          </>
        )}
      </main>
      <nav className="bottom-nav" aria-label="Navegación principal">
        {(
          [
            { id: "memories", label: "Recuerdos", icon: Images },
            { id: "music", label: "Música", icon: Music2 },
            { id: "words", label: "Palabras", icon: Mail },
            { id: "map", label: "Mapa", icon: MapPin },
            { id: "wishlist", label: "Wishlist", icon: Gift },
          ] as const
        ).filter(({id}) => !cloudEnabled || (id !== "map" && id !== "wishlist")).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            aria-current={page === id ? "page" : undefined}
            className={page === id ? "active" : ""}
            onClick={() => setPage(id)}
          >
            <Icon size={20} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <Player
        tracks={tracks}
        selectedId={selectedTrack}
        playRequest={playRequest}
        onSelect={setSelectedTrack}
      />
      {toast && (
        <div className="toast" role="status">
          <Heart size={16} />
          {toast}
        </div>
      )}
      {uploadType && library && (
        <UploadDialog
          preferences={library.albums}
          type={uploadType}
          maxFile={library.storage.maxFile}
          maxVideoFile={library.storage.maxVideoFile ?? library.storage.maxFile}
          available={availableBytes(library.storage)}
          initialAlbum={uploadAlbum}
          onClose={() => setUploadType(null)}
          onChanged={changed}
          albums={memoryAlbumNames(library.media, library.albums)}
          knownTags={library.media.flatMap((item) => item.tags)}
        />
      )}
      {noteEdit && (
        <NoteDialog
          note={noteEdit === "new" ? undefined : noteEdit}
          onClose={() => setNoteEdit(null)}
          onChanged={changed}
        />
      )}
      {backupOpen && <BackupDialog onClose={() => setBackupOpen(false)} />}
      {settingsOpen && library && (
        <SettingsDialog
          settings={library.settings}
          items={library.media.filter((m) => m.kind !== "audio")}
          onBackup={() => {
            setSettingsOpen(false);
            setBackupOpen(true);
          }}
          onClose={() => setSettingsOpen(false)}
          onChanged={changed}
        />
      )}
    </div>
  );
}
function Login({
  initialError,
  onLogin,
}: {
  initialError: string;
  onLogin: () => void;
}) {
  const [password, setPassword] = useState(""),
    [error, setError] = useState(initialError),
    [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/login", "POST", { password });
      onLogin();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="login-page">
      <div className="login-decoration" aria-hidden="true">
        <Cloud />
        <Heart />
      </div>
      <section className="login-card">
        <span className="brand-mark large">
          <Heart size={29} />
        </span>
        <span className="eyebrow">Un espacio sólo nuestro</span>
        <h1>
          Ailu, Tomy y<br />
          <em>todo lo vivido.</em>
        </h1>
        <p>
          Un rincón para volver a encontrarnos en nuestras fotos, canciones y
          palabras.
        </p>
        <form onSubmit={submit}>
          <label htmlFor="password">Nuestra contraseña</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-describedby="password-hints"
            required
            value={password}
            maxLength={256}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="La llave de nuestros recuerdos"
          />
          <div className="password-hints" id="password-hints">
            <strong>Las pistas de nuestra llave</strong>
            <p>Escribila toda de corrido, en minúsculas y sin espacios.</p>
            <ol>
              <li>
                Los primeros dígitos son un número muy importante para los dos y
                de un pilotito que se parece un poquito a mí.
              </li>
              <li>
                La segunda palabra es el lugar donde nos conocimos y nos sacamos
                nuestra primera foto, desde ese momento nunca te dejé de amar.
              </li>
              <li>
                La tercera es mi forma favorita de llamarte, es de tu color
                favorito y, si mirás para arriba, lo ves.
              </li>
            </ol>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary full-width" disabled={busy}>
            {busy ? (
              <LoaderCircle className="spin" size={19} />
            ) : (
              <Heart size={18} />
            )}{" "}
            {busy ? "Abriendo…" : "Entrar a nuestro rincón"}{" "}
            {!busy && <ArrowRight size={18} />}
          </button>
        </form>
        <small>
          <LockKeyhole size={13} /> Lo que hay acá, queda entre nosotros.
        </small>
      </section>
      <span className="login-bottom">
        nuestro rincón · hecho de Ailu y Tomy
      </span>
    </div>
  );
}
function SettingsDialog({
  settings,
  items,
  onBackup,
  onClose,
  onChanged,
}: {
  settings: Settings;
  items: Media[];
  onBackup: () => void;
  onClose: () => void;
  onChanged: (m: string) => Promise<void>;
}) {
  const [value, setValue] = useState(settings),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Dialog title="Nuestro toque personal" onClose={onClose} busy={busy}>
      <button
        className="button secondary full-width"
        disabled={busy}
        onClick={onBackup}
      >
        Descargar una copia de nuestros recuerdos
      </button>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api("/settings", "PATCH", value);
            await onChanged("Nuestro rincón, un poquito más nuestro.");
            onClose();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Nuestros nombres
          <input
            value={value.names}
            onChange={(e) => setValue({ ...value, names: e.target.value })}
            required
            maxLength={100}
          />
        </label>
        <label>
          Nombre del espacio
          <input
            value={value.title}
            onChange={(e) => setValue({ ...value, title: e.target.value })}
            required
            maxLength={80}
          />
        </label>
        <label>
          Juntos desde
          <input
            type="date"
            value={value.since}
            onChange={(e) => setValue({ ...value, since: e.target.value })}
          />
        </label>
        <label>
          Foto de portada
          <select
            aria-label="Foto de portada"
            value={value.coverId || ""}
            onChange={(e) => setValue({ ...value, coverId: e.target.value })}
          >
            <option value="">Automática: favorita o más reciente</option>
            {items
              .filter((i) => i.kind === "photo")
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
          </select>
        </label>
        <label>
          Recuerdo destacado
          <select
            aria-label="Recuerdo destacado"
            value={value.featuredId || ""}
            onChange={(e) => setValue({ ...value, featuredId: e.target.value })}
          >
            <option value="">Automático: favorito o más reciente</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.title}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <button className="button primary full-width" disabled={busy}>
          {busy ? "Guardando…" : "Guardar"}
        </button>
      </form>
    </Dialog>
  );
}

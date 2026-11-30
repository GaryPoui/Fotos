import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, Check, Gift, Heart, ImagePlus, Pencil, Plus } from "lucide-react";
import type { Wish, WishOwner } from "../../shared/types";
import { api, bytes, upload, wishPhotoUrl } from "../lib";
import { prepareImage } from "../prepare-image";
import { Dialog } from "./Dialog";

const owners = { ailu: "Ailu", tomy: "Tomy" } as const;

export function Wishlist({ wishes, maxFile, onChanged }: {
  wishes: Wish[];
  maxFile: number;
  onChanged: (message: string) => Promise<void>;
}) {
  const [owner, setOwner] = useState<WishOwner>("ailu");
  const [editing, setEditing] = useState<Wish | "new" | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const visible = wishes.filter((wish) => wish.owner === owner)
    .sort((a, b) => Number(a.purchased) - Number(b.purchased));

  async function togglePurchased(wish: Wish) {
    setPendingId(wish.id);
    setError("");
    try {
      await api("/wishlist/" + wish.id, "PATCH", { purchased: !wish.purchased });
      await onChanged(wish.purchased ? "Deseo pendiente otra vez" : "Deseo marcado como comprado");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="wishlist-page">
      <header className="wishlist-hero">
        <div>
          <span className="eyebrow"><Heart size={14} aria-hidden="true" /> Ailu y Tomy</span>
          <h1>Nuestra <em>Wishlist.</em></h1>
          <p>Ideas de regalos para sorprendernos.</p>
        </div>
        <span className="wishlist-hero-icon" aria-hidden="true"><Gift /></span>
      </header>

      <div className="wishlist-toolbar">
        <div className="wishlist-owners" role="group" aria-label="Elegir lista">
          {(Object.keys(owners) as WishOwner[]).map((person) => (
            <button key={person} type="button" aria-pressed={owner === person}
              className={"wishlist-owner " + person} onClick={() => setOwner(person)}>
              {owners[person]}
            </button>
          ))}
        </div>
        <button type="button" className="button primary" onClick={() => setEditing("new")}>
          <Plus size={18} aria-hidden="true" /> Agregar deseo
        </button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <section aria-label={"Wishlist de " + owners[owner]}>
        {visible.length === 0 ? (
          <div className="wishlist-empty">
            <Gift size={27} aria-hidden="true" />
            <h2>Todavía no hay deseos de {owners[owner]}</h2>
            <p>Agregá una idea para tenerla a mano.</p>
          </div>
        ) : (
          <ul className="wishlist-grid">
            {visible.map((wish) => (
              <li key={wish.id}>
                <article className={"wish-card" + (wish.purchased ? " is-purchased" : "")}>
                  <div className="wish-photo">
                    <img src={wishPhotoUrl(wish.id, true, wish.photoId)} alt="" loading="lazy" />
                    {wish.purchased && <span className="wish-badge"><Check size={14} aria-hidden="true" /> Comprado</span>}
                  </div>
                  <div className="wish-content">
                    <h2>{wish.title}</h2>
                    {wish.description && <p>{wish.description}</p>}
                    {wish.link && (
                      <a className="wish-link" href={wish.link} target="_blank" rel="noopener noreferrer">
                        Ver enlace <ArrowUpRight size={16} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  <button type="button" className="wish-check" aria-label={"Comprado: " + wish.title}
                    aria-pressed={wish.purchased} disabled={pendingId !== null}
                    title={wish.purchased ? "Volver a pendiente" : "Marcar como comprado"}
                    onClick={() => void togglePurchased(wish)}>
                    <Check size={20} aria-hidden="true" />
                  </button>
                  <button type="button" className="wish-check wish-edit" aria-label={"Editar deseo: " + wish.title}
                    title="Editar deseo" onClick={() => setEditing(wish)}>
                    <Pencil size={17} aria-hidden="true" />
                  </button>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
      {editing && <WishDialog owner={owner} wish={editing === "new" ? undefined : editing}
        maxFile={maxFile} onClose={() => setEditing(null)}
        onSaved={async () => { await onChanged("Deseo guardado"); setEditing(null); }} />}
    </section>
  );
}

function WishDialog({ owner, wish, maxFile, onClose, onSaved }: {
  owner: WishOwner;
  wish?: Wish;
  maxFile: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const uploadId = useRef("");
  const photoAction = wish ? "Cambiar imagen" : "Subir imagen";
  useEffect(() => {
    if (!file || /\.hei[cf]$/i.test(file.name) || /^image\/hei[cf]/i.test(file.type)) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (!file && !wish)) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const link = String(form.get("link") ?? "").trim();
    if (!title || (link && !/^https?:\/\//i.test(link))) {
      setError(!title ? "Escribí el nombre del deseo." : "Usá un enlace que empiece con https:// o http://.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const description = String(form.get("description") ?? "").trim();
      const fields = { title, link, description };
      if (file) {
        setStatus("Preparando foto…");
        const photo = await prepareImage(file, maxFile, setStatus);
        if (photo.size > maxFile) throw new Error("La foto supera el límite de " + bytes(maxFile) + ".");
        await upload(photo, wish ? { ...fields, expectedPhotoId: wish.photoId ?? wish.id } : { ...fields, owner }, (percent) => {
          setStatus(percent === 100 ? "Guardando deseo…" : "Subiendo foto: " + percent + "%");
        }, { id: uploadId.current, target: "wishlist", wishId: wish?.id });
      } else if (wish) {
        setStatus("Guardando deseo…");
        await api("/wishlist/" + wish.id, "PATCH", fields);
      }
      await onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  return (
    <Dialog title={wish ? "Editar deseo de " + owners[wish.owner] : "Nuevo deseo de " + owners[owner]} onClose={onClose} busy={busy}>
      <form onSubmit={save} className="wish-form">
        <label className="wish-image-label">Foto
          <span className="wish-image-picker">
            <input type="file" aria-label={photoAction} required={!wish} disabled={busy}
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif,.heic,.heif"
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null);
                uploadId.current = crypto.randomUUID();
              }} />
            <span className="wish-image-action" aria-hidden="true">
              <ImagePlus size={18} /> {photoAction}
            </span>
            <span className="wish-image-filename" title={file?.name} aria-hidden="true">
              {file?.name ?? (wish ? "Imagen actual" : "Ninguna imagen seleccionada")}
            </span>
          </span>
        </label>
        {preview && <img className="wish-preview" src={preview} alt="Vista previa de la foto" />}
        {!file && wish && <img className="wish-preview" src={wishPhotoUrl(wish.id, true, wish.photoId)} alt="Imagen actual del deseo" />}
        <label>Nombre<input name="title" defaultValue={wish?.title} required maxLength={150} disabled={busy} /></label>
        <label>Enlace <span className="muted">(opcional)</span>
          <input name="link" type="url" defaultValue={wish?.link} placeholder="https://…" maxLength={2048} disabled={busy} />
        </label>
        <label>Descripción <span className="muted">(opcional)</span>
          <textarea name="description" defaultValue={wish?.description} rows={3} maxLength={500} disabled={busy} />
        </label>
        {status && <p role="status">{status}</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="button primary" disabled={busy}>Guardar deseo</button>
        </div>
      </form>
    </Dialog>
  );
}

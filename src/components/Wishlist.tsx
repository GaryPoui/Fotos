import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, Check, Gift, Heart, ImagePlus, Plus } from "lucide-react";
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
  const [adding, setAdding] = useState(false);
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
        <button type="button" className="button primary" onClick={() => setAdding(true)}>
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
                    <img src={wishPhotoUrl(wish.id, true)} alt="" loading="lazy" />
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
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>
      {adding && <WishDialog owner={owner} maxFile={maxFile} onClose={() => setAdding(false)}
        onSaved={async () => { await onChanged("Deseo guardado"); setAdding(false); }} />}
    </section>
  );
}

function WishDialog({ owner, maxFile, onClose, onSaved }: {
  owner: WishOwner;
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
    if (!file || busy) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const link = String(form.get("link") ?? "").trim();
    if (!title || (link && !/^https?:\/\//i.test(link))) {
      setError(!title ? "Escribí el nombre del deseo." : "Usá un enlace que empiece con https:// o http://.");
      return;
    }
    setBusy(true);
    setError("");
    setStatus("Preparando foto…");
    try {
      const photo = await prepareImage(file, maxFile, setStatus);
      if (photo.size > maxFile) throw new Error("La foto supera el límite de " + bytes(maxFile) + ".");
      const description = String(form.get("description") ?? "").trim();
      await upload(photo, { owner, title, link, description }, (percent) => {
        setStatus(percent === 100 ? "Guardando deseo…" : "Subiendo foto: " + percent + "%");
      }, { id: uploadId.current, target: "wishlist" });
      await onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  return (
    <Dialog title={"Nuevo deseo de " + owners[owner]} onClose={onClose} busy={busy}>
      <form onSubmit={save} className="wish-form">
        <label className="wish-image-label">Foto
          <span className="wish-image-picker">
            <input type="file" aria-label="Subir imagen" required disabled={busy}
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif,.heic,.heif"
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null);
                uploadId.current = crypto.randomUUID();
              }} />
            <span className="wish-image-action" aria-hidden="true">
              <ImagePlus size={18} /> Subir imagen
            </span>
            <span className="wish-image-filename" title={file?.name} aria-hidden="true">
              {file?.name ?? "Ninguna imagen seleccionada"}
            </span>
          </span>
        </label>
        {preview && <img className="wish-preview" src={preview} alt="Vista previa de la foto" />}
        <label>Nombre<input name="title" required maxLength={150} disabled={busy} /></label>
        <label>Enlace <span className="muted">(opcional)</span>
          <input name="link" type="url" placeholder="https://…" maxLength={2048} disabled={busy} />
        </label>
        <label>Descripción <span className="muted">(opcional)</span>
          <textarea name="description" rows={3} maxLength={500} disabled={busy} />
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

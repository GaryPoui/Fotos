import { useEffect, useMemo, useState } from "react";
import {
  Search,
  SlidersHorizontal,
  Grid2X2,
  CalendarDays,
  GalleryHorizontalEnd,
  Heart,
  Play,
  Images,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import type { Media, AlbumCustomization } from "../../shared/types";
import { albumTitle, albumKey, memoryAlbumNames } from "../../shared/albums";
import { canonicalTags } from "../../shared/media-labels";
import { LabelSuggestions } from "./LabelSuggestions";
import { AlbumDialog } from "./AlbumDialog";
import { api, formatDate, mediaUrl } from "../lib";
import { Confirm, Dialog } from "./Dialog";
import { Revisit } from "./Revisit";
import { onThisDay } from "../moments";
import { compareMedia } from "../../shared/photo-clock";
import { Viewer } from "./Viewer";
type View = "grid" | "timeline" | "carousel";
export function Gallery({
  items,
  preferences = [],
  requestedMemory,
  calendarToday,
  onUpload,
  onChanged,
  onError,
}: {
  items: Media[];
  preferences?: AlbumCustomization[];
  requestedMemory?: { id: string; nonce: number };
  calendarToday: string;
  onUpload: (album?: string) => void;
  onChanged: (m: string) => Promise<void>;
  onError: (e: string) => void;
}) {
  const [dayOnly, setDayOnly] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<string | null>(null);
  const [query, setQuery] = useState(""),
    [album, setAlbum] = useState(""),
    [kind, setKind] = useState(""),
    [favorites, setFavorites] = useState(false),
    [sort, setSort] = useState("desc"),
    [filters, setFilters] = useState(false);
  const [view, setView] = useState<View>(() => {
    try {
      const stored = localStorage.getItem("rincon-view");
      return stored === "timeline" || stored === "carousel" ? stored : "grid";
    } catch {
      return "grid";
    }
  });
  const [selected, setSelected] = useState<string | null>(null),
    [editing, setEditing] = useState<Media | null>(null),
    [deleting, setDeleting] = useState<Media | null>(null);
  useEffect(() => {
    if (requestedMemory && items.some((i) => i.id === requestedMemory.id)) {
      setQuery("");
      setAlbum("");
      setKind("");
      setFavorites(false);
      setDayOnly(false);
      setSelected(requestedMemory.id);
    }
  }, [requestedMemory]);
  const filtered = useMemo(
    () =>
      items
        .filter(
          (item) =>
            (!dayOnly || onThisDay([item], calendarToday).length > 0) &&
            (!album || item.album === album) &&
            (!kind || item.kind === kind) &&
            (!favorites || item.favorite) &&
            [item.title, albumTitle(item.album, preferences), ...item.tags]
              .join(" ")
              .toLocaleLowerCase("es")
              .includes(query.toLocaleLowerCase("es")),
        )
        .sort((a, b) =>
          compareMedia(a, b, sort === "asc" ? "asc" : "desc"),
        ),
    [items, preferences, album, kind, favorites, query, sort, dayOnly, calendarToday],
  );
  const albums = memoryAlbumNames(items, preferences);
  const emptyAlbum = album && !items.some((item) => item.album === album);
  useEffect(() => {
    if (selected && !filtered.some((item) => item.id === selected))
      setSelected(null);
  }, [selected, filtered]);
  const favorite = async (item: Media) => {
    try {
      await api("/media/" + item.id, "PATCH", { favorite: !item.favorite });
      await onChanged(
        item.favorite ? "Quitado de favoritos." : "Un favorito más.",
      );
    } catch (e) {
      onError((e as Error).message);
    }
  };
  const card = (item: Media) => (
    <article className="memory-card" key={item.id}>
      <button
        className="memory-image"
        onClick={() => setSelected(item.id)}
        aria-label={"Abrir " + item.title}
      >
        {item.kind === "photo" ? (
          <img src={mediaUrl(item.id, true)} alt={item.title} loading="lazy" />
        ) : (
          <>
            <video
              src={mediaUrl(item.id)}
              preload="metadata"
              muted
              playsInline
            />
            <span className="video-badge">
              <Play size={16} fill="currentColor" /> Video
            </span>
          </>
        )}
      </button>
      <button
        className={"favorite-button " + (item.favorite ? "is-favorite" : "")}
        aria-label={
          (item.favorite ? "Quitar favorito: " : "Marcar favorito: ") +
          item.title
        }
        aria-pressed={item.favorite}
        onClick={() => void favorite(item)}
      >
        <Heart size={18} fill={item.favorite ? "currentColor" : "none"} />
      </button>
      <div className="memory-caption">
        <h3>{item.title}</h3>
        <p>
          {formatDate(item.date)}
          {item.album && <span> · {albumTitle(item.album, preferences)}</span>}
        </p>
      </div>
    </article>
  );
  return (
    <>
      <Revisit
        items={items}
        today={calendarToday}
        album={album}
        albumNames={albums}
        preferences={preferences}
        onEditAlbum={setEditingAlbum}
        onOpen={(id) => {
          setQuery("");
          setAlbum("");
          setKind("");
          setFavorites(false);
          setDayOnly(false);
          setSelected(id);
        }}
        onAlbum={(name) => {
          setAlbum(name);
          setDayOnly(false);
          setQuery("");
          setKind("");
          setFavorites(false);
        }}
        onDay={() => {
          setDayOnly(true);
          setAlbum("");
          setQuery("");
          setKind("");
          setFavorites(false);
        }}
      />
      {(dayOnly || album) && (
        <div className="active-memory-filter" role="status">
          <span>{dayOnly ? "Un día como hoy" : "Álbum: " + albumTitle(album, preferences)}</span>
          <button
            className="icon-button"
            aria-label="Quitar filtro de fecha o álbum"
            onClick={() => {
              setDayOnly(false);
              setAlbum("");
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="gallery-toolbar">
        <div className="searchbox">
          <Search size={18} />
          <input
            aria-label="Buscar recuerdos"
            placeholder="Buscar un recuerdo…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              className="icon-button"
              aria-label="Limpiar búsqueda"
              onClick={() => setQuery("")}
            >
              <X size={16} />
            </button>
          )}
        </div>
        <button
          className={"icon-button filter-toggle " + (filters ? "selected" : "")}
          aria-label="Mostrar filtros"
          aria-expanded={filters}
          onClick={() => setFilters(!filters)}
        >
          <SlidersHorizontal size={19} />
        </button>
      </div>
      <div className="gallery-options">
        <div className="view-switch" aria-label="Vista de recuerdos">
          {(
            [
              { value: "grid", icon: Grid2X2, label: "Mosaico" },
              {
                value: "timeline",
                icon: CalendarDays,
                label: "Línea de tiempo",
              },
              {
                value: "carousel",
                icon: GalleryHorizontalEnd,
                label: "Carrusel",
              },
            ] as const
          ).map(({ value, icon: Icon, label }) => (
            <button
              key={value}
              aria-label={label}
              aria-pressed={view === value}
              className={view === value ? "active" : ""}
              onClick={() => {
                setView(value);
                try {
                  localStorage.setItem("rincon-view", value);
                } catch {
                  /* Preference only */
                }
              }}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          className={"favorites-filter " + (favorites ? "selected" : "")}
          aria-pressed={favorites}
          onClick={() => setFavorites(!favorites)}
        >
          <Heart size={16} fill={favorites ? "currentColor" : "none"} />
          <span>Favoritos</span>
        </button>
      </div>
      {filters && (
        <div className="filter-panel">
          <label>
            Álbum
            <select value={album} onChange={(e) => setAlbum(e.target.value)}>
              <option value="">Todos los álbumes</option>
              {albums.map((a) => (
                <option key={a} value={a}>{albumTitle(a, preferences)}</option>
              ))}
            </select>
          </label>
          <label>
            Tipo
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">Fotos y videos</option>
              <option value="photo">Fotos</option>
              <option value="video">Videos</option>
            </select>
          </label>
          <label>
            Orden
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="desc">Más recientes primero</option>
              <option value="asc">Más antiguos primero</option>
            </select>
          </label>
        </div>
      )}
      {emptyAlbum ? (
        <div className="empty-state compact">
          <Images size={32} aria-hidden="true" />
          <h3>Todavía no hay recuerdos en {albumTitle(album, preferences)}</h3>
          <button className="button secondary" onClick={() => onUpload(albumTitle(album, preferences))}>
            Subir al álbum
          </button>
        </div>
      ) : !items.length ? (
        <div className="empty-state">
          <div className="empty-art" aria-hidden="true">
            <div className="mini-photo">
              <Images size={40} />
              <Heart size={20} />
            </div>
            <span>✧</span>
          </div>
          <h3>
            Lo mejor de nosotros,
            <br />
            en un mismo lugar.
          </h3>
          <p>
            Subí esa foto que siempre te hace sonreír.
            <br />
            Este álbum lo escribimos de a dos.
          </p>
          <button className="button secondary" onClick={() => onUpload()}>
            Guardar nuestro primer recuerdo
          </button>
          <small>Fotos y videos · privados, siempre</small>
        </div>
      ) : !filtered.length ? (
        <div className="empty-state compact">
          <Search size={32} />
          <h3>No encontramos ese momento</h3>
          <p>Probá otra búsqueda o cambiá los filtros.</p>
          <button
            className="button secondary"
            onClick={() => {
              setQuery("");
              setAlbum("");
              setKind("");
              setFavorites(false);
              setDayOnly(false);
            }}
          >
            Ver todos los recuerdos
          </button>
        </div>
      ) : view === "carousel" ? (
        <Viewer
          key={filtered.map((i) => i.id).join(",")}
          preferences={preferences}
          items={filtered}
          initialId={filtered[0].id}
          inline
          onClose={() => {}}
          onOpen={setSelected}
          onEdit={setEditing}
          onDelete={setDeleting}
          onFavorite={favorite}
        />
      ) : view === "grid" ? (
        <div className="memory-grid">{filtered.map(card)}</div>
      ) : (
        <div className="timeline">
          {[...new Set(filtered.map((i) => i.date.slice(0, 7)))].map(
            (month) => (
              <section key={month}>
                <h3 className="month-label">
                  <span />
                  {new Intl.DateTimeFormat("es-AR", {
                    month: "long",
                    year: "numeric",
                  }).format(new Date(month + "-15T12:00:00"))}
                </h3>
                <div className="memory-grid">
                  {filtered.filter((i) => i.date.startsWith(month)).map(card)}
                </div>
              </section>
            ),
          )}
        </div>
      )}
      {selected && filtered.some((i) => i.id === selected) && (
        <Viewer
          preferences={preferences}
          items={filtered}
          initialId={selected}
          onClose={() => setSelected(null)}
          onEdit={(item) => {
            setSelected(null);
            setEditing(item);
          }}
          onDelete={(item) => {
            setSelected(null);
            setDeleting(item);
          }}
          onFavorite={favorite}
        />
      )}
      {editing && (
        <EditMedia
          item={editing}
          albums={albums}
          knownTags={items.flatMap((item) => item.tags)}
          preferences={preferences}
          onClose={() => setEditing(null)}
          onChanged={onChanged}
        />
      )}
      {deleting && (
        <Confirm
          title="¿Eliminar este recuerdo?"
          body={
            "“" +
            deleting.title +
            "” se eliminará junto con su archivo. Esta acción no se puede deshacer."
          }
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await api("/media/" + deleting.id, "DELETE");
              setDeleting(null);
              await onChanged("Recuerdo eliminado.");
            } catch (e) {
              onError((e as Error).message);
            }
          }}
        />
      )}
      {editingAlbum && <AlbumDialog album={editingAlbum} items={items} preferences={preferences} onClose={() => setEditingAlbum(null)} onChanged={onChanged} />}
    </>
  );
}
function EditMedia({
  item,
  albums,
  knownTags,
  preferences,
  onClose,
  onChanged,
}: {
  item: Media;
  albums: string[];
  knownTags: string[];
  preferences: AlbumCustomization[];
  onClose: () => void;
  onChanged: (m: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(item.title),
    [date, setDate] = useState(item.date),
    [album, setAlbum] = useState(albumTitle(item.album, preferences)),
    [tags, setTags] = useState(item.tags.join(", ")),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Dialog title="Los detalles del recuerdo" onClose={onClose} busy={busy}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api("/media/" + item.id, "PATCH", {
              title,
              date,
              album: album === albumTitle(item.album, preferences) ? item.album : albumKey(album, preferences, albums),
              tags: tags === item.tags.join(", ") ? item.tags : canonicalTags(tags.split(","), knownTags, item.tags),
            });
            await onChanged("Detalles guardados.");
            onClose();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Título
          <input
            required
            maxLength={150}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <div className="form-row">
          <label>
            Fecha
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <LabelSuggestions label="Álbum" value={album} onChange={setAlbum}
            options={albums.map(name => albumTitle(name, preferences))} disabled={busy} />
        </div>
        <LabelSuggestions label="Etiquetas" multiple value={tags} onChange={setTags}
          options={knownTags} disabled={busy} />
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <button className="button primary full-width" disabled={busy}>
          Guardar detalles
        </button>
      </form>
    </Dialog>
  );
}

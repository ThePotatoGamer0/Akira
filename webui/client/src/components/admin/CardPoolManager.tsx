import { useEffect, useMemo, useState } from "react";
import { Trash2, X } from "lucide-react";
import { apiUrl } from "../../hooks/useAuth.js";
import { ConfirmPop } from "../ConfirmPop.js";
import { useToast } from "../Toast.js";

type FetchApi = (path: string, init?: RequestInit) => Promise<Response>;

type SeriesRow = {
  id: string;
  name: string;
  slug: string;
  characterCount: number;
  coverUrl: string | null;
};

type CharacterRow = {
  id: string;
  name: string;
  slug: string;
  role: string | null;
  aliases: string[];
  variantCount: number;
  series: { id: string; name: string; slug: string };
  portraitUrl: string | null;
};

const MAX_SHOWN = 160;

function matchesQuery(character: CharacterRow, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  const haystack = [
    character.name,
    character.slug,
    character.series.name,
    character.series.slug,
    ...character.aliases,
  ]
    .join(" ")
    .toLowerCase();
  return query.split(/\s+/).every((word) => haystack.includes(word));
}

function CharacterPoster(props: {
  character: CharacterRow;
  onRemove: (character: CharacterRow) => void;
}) {
  const { character } = props;
  const note = `${character.series.name}${character.role === "MAIN" ? " · Main" : character.role ? ` · ${character.role.toLowerCase()}` : ""}`;
  return (
    <div className="catalog-poster">
      <div className="catalog-poster__hit">
        {character.portraitUrl ? (
          <img src={apiUrl(character.portraitUrl)} alt="" loading="lazy" />
        ) : (
          <span className="catalog-poster__empty admin-poster-empty">
            {character.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="catalog-poster__shade">
          <span className="catalog-poster__copy">
            <span className="catalog-poster__title">{character.name}</span>
            <span className="catalog-poster__note">{note}</span>
          </span>
          <span className="catalog-poster__score">
            <span className="catalog-poster__count">
              {character.variantCount}
              <span className="admin-poster-suffix"> edition{character.variantCount === 1 ? "" : "s"}</span>
            </span>
          </span>
        </span>
      </div>
      <button
        type="button"
        className="catalog-poster__pin"
        aria-label={`Remove ${character.name}`}
        title={`Remove ${character.name}`}
        onClick={() => props.onRemove(character)}
      >
        <Trash2 size={14} strokeWidth={2.2} />
      </button>
    </div>
  );
}

function SeriesPoster(props: { series: SeriesRow; onPick: (slug: string) => void }) {
  const { series } = props;
  return (
    <div className="catalog-poster">
      <button
        type="button"
        className="catalog-poster__hit admin-poster-hit"
        aria-label={`View ${series.name}, ${series.characterCount} characters`}
        onClick={() => props.onPick(series.slug)}
      >
        {series.coverUrl ? (
          <img src={apiUrl(series.coverUrl)} alt="" loading="lazy" />
        ) : (
          <span className="catalog-poster__empty admin-poster-empty">
            {series.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="catalog-poster__shade">
          <span className="catalog-poster__copy">
            <span className="catalog-poster__title">{series.name}</span>
            <span className="catalog-poster__note">Series</span>
          </span>
          <span className="catalog-poster__score">
            <span className="catalog-poster__count">
              {series.characterCount}
              <span className="admin-poster-suffix"> character{series.characterCount === 1 ? "" : "s"}</span>
            </span>
          </span>
        </span>
      </button>
    </div>
  );
}

export function CardPoolManager(props: { fetchApi: FetchApi }) {
  const toast = useToast();
  const [rows, setRows] = useState<CharacterRow[]>([]);
  const [seriesRows, setSeriesRows] = useState<SeriesRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedSeries, setSelectedSeries] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [seriesSlug, setSeriesSlug] = useState("");
  const [seriesName, setSeriesName] = useState("");
  const [characterName, setCharacterName] = useState("");
  const [characterSlug, setCharacterSlug] = useState("");
  const [pending, setPending] = useState<CharacterRow | null>(null);
  const [removing, setRemoving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await props.fetchApi("/admin/characters");
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setLoadError(body.error ?? "Akira couldn't load the characters.");
        return;
      }
      setLoadError(null);
      const body = (await res.json()) as { characters: CharacterRow[]; series: SeriesRow[] };
      setRows(body.characters);
      setSeriesRows(body.series);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [props.fetchApi]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const res = await props.fetchApi("/admin/characters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seriesSlug,
        seriesName: seriesName || undefined,
        characterName,
        characterSlug,
      }),
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast(body.error ?? "Could not add that character.", "error");
      return;
    }
    toast("Character added - run asset generation to render new cards.", "success");
    setCharacterName("");
    setCharacterSlug("");
    setShowAdd(false);
    await load();
  }

  async function remove(row: CharacterRow) {
    if (removing) return;
    setRemoving(true);
    const res = await props.fetchApi(`/admin/characters/${row.id}`, { method: "DELETE" });
    setRemoving(false);
    setPending(null);
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      toast(body.error ?? "Could not remove that character.", "error");
      return;
    }
    toast(`${row.name} removed from the pool.`, "success");
    await load();
  }

  const selectedSeriesRow = seriesRows.find((row) => row.slug === selectedSeries) ?? null;
  const baseCharacters = useMemo(
    () => (selectedSeries ? rows.filter((row) => row.series.slug === selectedSeries) : rows),
    [rows, selectedSeries],
  );
  const shownCharacters = useMemo(() => {
    if (!selectedSeries && !query.trim()) return [];
    return baseCharacters.filter((row) => matchesQuery(row, query)).slice(0, MAX_SHOWN);
  }, [baseCharacters, query, selectedSeries]);
  const matchingTotal = useMemo(() => {
    if (!selectedSeries && !query.trim()) return 0;
    return baseCharacters.filter((row) => matchesQuery(row, query)).length;
  }, [baseCharacters, query, selectedSeries]);
  const showSeries = !selectedSeries && !query.trim();

  return (
    <div className="panel admin-characters">
      <div className="admin-panel-head">
        <div>
          <h3>Characters</h3>
          <p className="admin-meta">
            {loading
              ? "Loading characters…"
              : `${rows.length.toLocaleString("en-US")} characters across ${seriesRows.length} series`}
          </p>
        </div>
        <button type="button" onClick={() => setShowAdd((value) => !value)}>
          {showAdd ? "Close add character" : "+ Add character"}
        </button>
      </div>

      {showAdd ? (
        <form className="admin-add-character" onSubmit={(e) => void add(e)}>
          <div className="admin-grid">
            <label>
              Series slug
              <input value={seriesSlug} onChange={(e) => setSeriesSlug(e.target.value)} placeholder="e.g. magical-girls" />
            </label>
            <label>
              Series display name (optional)
              <input value={seriesName} onChange={(e) => setSeriesName(e.target.value)} />
            </label>
            <label>
              Character name
              <input value={characterName} onChange={(e) => setCharacterName(e.target.value)} />
            </label>
            <label>
              Character slug
              <input value={characterSlug} onChange={(e) => setCharacterSlug(e.target.value)} />
            </label>
          </div>
          <button type="submit">Add character</button>
        </form>
      ) : null}

      <div className="collection-tools admin-character-tools">
        <div className="catalog-searchbar">
          {selectedSeriesRow ? (
            <span className="catalog-filter">
              <span>{selectedSeriesRow.name}</span>
              <button
                type="button"
                aria-label={`Remove ${selectedSeriesRow.name} filter`}
                onClick={() => setSelectedSeries("")}
              >
                <X size={12} strokeWidth={2.5} />
              </button>
            </span>
          ) : null}
          <input
            className="catalog-searchbar__input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              selectedSeriesRow
                ? "Filter characters in this series"
                : "Search a character, series, or alias"
            }
            aria-label={selectedSeriesRow ? "Filter characters in this series" : "Search characters"}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      </div>

      {loadError ? <p className="admin-error">{loadError}</p> : null}

      {!loading && !loadError && showSeries ? (
        <div className="catalog-grid">
          {seriesRows.map((series) => (
            <SeriesPoster key={series.id} series={series} onPick={(slug) => setSelectedSeries(slug)} />
          ))}
        </div>
      ) : null}

      {!loading && !loadError && !showSeries ? (
        <>
          <p className="admin-meta admin-character-count">
            {matchingTotal > shownCharacters.length
              ? `Showing ${shownCharacters.length} of ${matchingTotal} characters`
              : `${matchingTotal} character${matchingTotal === 1 ? "" : "s"}`}
          </p>
          {shownCharacters.length === 0 ? (
            <p className="admin-empty">No characters matched.</p>
          ) : (
            <div className="catalog-grid">
              {shownCharacters.map((character) => (
                <CharacterPoster key={character.id} character={character} onRemove={setPending} />
              ))}
            </div>
          )}
        </>
      ) : null}

      {pending ? (
        <ConfirmPop
          title={`Remove ${pending.name}?`}
          body={`${pending.series.name} will lose this character from the pool.`}
          confirmLabel={removing ? "Removing…" : "Remove character"}
          busy={removing}
          onConfirm={() => void remove(pending)}
          onCancel={() => { if (!removing) setPending(null); }}
        />
      ) : null}
    </div>
  );
}

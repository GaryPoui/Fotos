import { useId, useRef, useState, type KeyboardEvent } from "react";
import { labelKey } from "../../shared/media-labels";

export function LabelSuggestions({ label, value, options, onChange, disabled, multiple = false, placeholder }: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  disabled?: boolean;
  multiple?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [selected, setSelected] = useState(-1);
  const position = Math.min(caret ?? value.length, value.length);
  const start = multiple && position > 0 ? value.lastIndexOf(",", position - 1) + 1 : 0;
  const comma = multiple ? value.indexOf(",", position) : -1;
  const end = comma === -1 ? value.length : comma;
  const token = value.slice(start, end).trim();
  const matchKey = (text: string) => multiple ? labelKey(text).replace(/^@/, "") : labelKey(text);
  const query = matchKey(token);
  const selectedTags = multiple
    ? new Set((value.slice(0, start) + "," + value.slice(end)).split(",").map(labelKey))
    : new Set<string>();
  const seen = new Set<string>();
  const matches = options.filter((option) => {
    const key = labelKey(option);
    if (!key || selectedTags.has(key) || seen.has(key)) return false;
    seen.add(key);
    return matchKey(option).includes(query) && option !== token;
  }).sort((a, b) => Number(matchKey(b).startsWith(query)) - Number(matchKey(a).startsWith(query)) || a.localeCompare(b, "es")).slice(0, 8);
  const open = !disabled && focused && !dismissed && !!token && matches.length > 0;

  function choose(option: string) {
    const prefix = value.slice(0, start) + (start > 0 ? " " : "");
    const next = prefix + option + value.slice(end);
    onChange(next);
    setCaret(prefix.length + option.length);
    setDismissed(true);
    setSelected(-1);
    requestAnimationFrame(() => {
      const field = input.current;
      if (field && document.activeElement === field)
        field.setSelectionRange(prefix.length + option.length, prefix.length + option.length);
    });
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (!open || event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? selected + 1 : selected < 0 ? matches.length - 1 : selected - 1;
      setSelected((next + matches.length) % matches.length);
    } else if (event.key === "Enter" && matches[selected]) {
      event.preventDefault();
      choose(matches[selected]);
    }
  }

  return (
    <div className={"label-suggestions" + (multiple ? " label-suggestions-tags" : "")}>
      <label htmlFor={id}>{label}</label>
      <input id={id} ref={input} role="combobox" aria-autocomplete="list"
        aria-expanded={open} aria-controls={open ? id + "-options" : undefined}
        aria-activedescendant={open && matches[selected] ? id + "-" + selected : undefined}
        autoComplete="off" maxLength={multiple ? 350 : 80} placeholder={placeholder}
        disabled={disabled} value={value} onKeyDown={navigate}
        onFocus={() => { setFocused(true); setDismissed(false); }}
        onBlur={() => { setFocused(false); setSelected(-1); }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
        onChange={(event) => {
          setCaret(event.currentTarget.selectionStart);
          setSelected(-1);
          setDismissed(false);
          onChange(event.currentTarget.value);
        }} />
      {open && (
        <ul id={id + "-options"} className="label-options" role="listbox" aria-label={"Sugerencias de " + label.toLocaleLowerCase("es")}>
          {matches.map((option, index) => (
            <li key={option} id={id + "-" + index} role="option" aria-selected={index === selected}
              onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
              {option}
            </li>
          ))}
        </ul>
      )}
      {multiple && <small>Separá las etiquetas con comas.</small>}
    </div>
  );
}

"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Reveal from "./reveal";
import { useLang } from "./lang-context";
import { LOCK_MS, MAX_ATTEMPTS, verifyPin } from "@/lib/pin";
import { autoPush, hydrateFromServer, rememberPin } from "@/lib/sync-client";
import {
  EMPTY_DREAM_STORE,
  compressImage,
  linkHost,
  loadDreamStore,
  normalizeLink,
  saveDreamStore,
  type DreamPatch,
  type DreamStore,
  type DreamStoreItem,
} from "@/lib/dream";

type DreamImage = { src: string; alt: string };

type DreamItem = {
  id: string;
  name: string;
  sub: string;
  brand: string;
  shop: string;
  price: string;
  priceNote: string;
  tag: string;
  tagLabel: string;
  badge: string;
  images: DreamImage[];
  specs: string[];
  why: string;
  note: string;
  link: string;
};

const TAG_ORDER = ["all", "laptop", "gear", "fun"];

type Pending =
  | { type: "add" }
  | { type: "edit"; item: DreamItem }
  | { type: "remove"; item: DreamItem }
  | null;

export default function Dream() {
  const { t } = useLang();
  const copy = t.dream;
  const pins = t.productivity.videos;

  const [store, setStore] = useState<DreamStore>(EMPTY_DREAM_STORE);
  const [filter, setFilter] = useState("all");
  const [active, setActive] = useState<DreamItem | null>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const adminRef = useRef<HTMLDialogElement>(null);

  const [pending, setPending] = useState<Pending>(null);
  const [step, setStep] = useState<"pin" | "form">("pin");
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [, setTick] = useState(0);

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [tag, setTag] = useState("laptop");
  const [link, setLink] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageData, setImageData] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [uploading, setUploading] = useState(false);

  const pinRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const local = loadDreamStore();
    setStore(local);
    const empty =
      local.added.length === 0 &&
      local.removed.length === 0 &&
      Object.keys(local.edits).length === 0;
    if (!empty) return;
    hydrateFromServer<DreamStore>("dream").then((remote) => {
      if (!remote) return;
      setStore(remote);
      saveDreamStore(remote);
    });
  }, []);

  useEffect(() => {
    if (!lockedUntil) return;
    const id = window.setInterval(() => setTick((value) => value + 1), 500);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const lockedFor = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
  const locked = lockedFor > 0;

  const tagLabel = useCallback(
    (id: string) => copy.filters.find((f) => f.id === id)?.label ?? id,
    [copy.filters],
  );

  const items = useMemo<DreamItem[]>(() => {
    const removed = new Set(store.removed);

    const base: DreamItem[] = copy.items.map((item) => ({
      id: item.id,
      name: item.name,
      sub: item.sub,
      brand: item.brand,
      shop: item.shop,
      price: item.price,
      priceNote: item.priceNote,
      tag: item.tag,
      tagLabel: item.tagLabel,
      badge: item.badge,
      images: item.images.map((image) => ({ src: image.src, alt: image.alt })),
      specs: [...item.specs],
      why: item.why,
      note: item.note,
      link: item.link,
    }));

    const added: DreamItem[] = store.added.map((item: DreamStoreItem) => ({
      id: item.id,
      name: item.name,
      sub: "",
      brand: linkHost(item.link),
      shop: linkHost(item.link),
      price: item.price,
      priceNote: "",
      tag: item.tag,
      tagLabel: tagLabel(item.tag),
      badge: "",
      images: item.image ? [{ src: item.image, alt: item.name }] : [],
      specs: [],
      why: item.note,
      note: "",
      link: item.link,
    }));

    return [...base, ...added]
      .filter((item) => !removed.has(item.id))
      .map((item) => applyEdit(item, store.edits[item.id], tagLabel));
  }, [copy.items, store, tagLabel]);

  const visible = filter === "all" ? items : items.filter((item) => item.tag === filter);

  const update = useCallback(
    (next: DreamStore): boolean => {
      const saved = saveDreamStore(next);
      setStore(next);
      if (!saved) setFormError(copy.saveFailed);
      else void autoPush("dream", next);
      return saved;
    },
    [copy.saveFailed],
  );

  const closeAdmin = useCallback(() => {
    setPending(null);
    setStep("pin");
    setPin("");
    setPinError("");
    setFormError("");
  }, []);

  const openAdmin = useCallback((action: Pending) => {
    setPin("");
    setPinError("");
    setFormError("");
    setStep("pin");
    setPending(action);
  }, []);

  function resetForm() {
    setName("");
    setPrice("");
    setTag("laptop");
    setLink("");
    setImageUrl("");
    setImageData("");
    setNote("");
    setFormError("");
  }

  function startAdd() {
    resetForm();
    openAdmin({ type: "add" });
  }

  function startEdit(item: DreamItem) {
    const first = item.images[0]?.src ?? "";
    setName(item.name);
    setPrice(item.price);
    setTag(item.tag);
    setLink(item.link);
    setNote(item.why);
    if (first.startsWith("data:")) {
      setImageData(first);
      setImageUrl("");
    } else {
      setImageData("");
      setImageUrl(first);
    }
    setFormError("");
    setActive(null);
    openAdmin({ type: "edit", item });
  }

  useEffect(() => {
    const element = adminRef.current;
    if (!element) return;
    if (pending && !element.open) element.showModal();
    if (!pending && element.open) element.close();
  }, [pending]);

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (active && !element.open) element.showModal();
    if (!active && element.open) element.close();
  }, [active]);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      if (step === "form") nameRef.current?.focus();
      else pinRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [pending, step]);

  useEffect(() => {
    if (!pending && !active) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [pending, active]);

  async function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending || locked) return;
    if (!/^\d{6}$/.test(pin)) {
      setPinError(pins.pinWrong.replace("{n}", String(MAX_ATTEMPTS - attempts)));
      return;
    }
    const ok = await verifyPin(pin);
    if (!ok) {
      const next = attempts + 1;
      setPin("");
      if (next >= MAX_ATTEMPTS) {
        setAttempts(0);
        setLockedUntil(Date.now() + LOCK_MS);
        setPinError(pins.pinLocked.replace("{s}", String(Math.round(LOCK_MS / 1000))));
      } else {
        setAttempts(next);
        setPinError(pins.pinWrong.replace("{n}", String(MAX_ATTEMPTS - next)));
      }
      return;
    }
    setPin("");
    setPinError("");
    setAttempts(0);
    rememberPin(pin);

    if (pending.type === "add" || pending.type === "edit") {
      setStep("form");
      return;
    }
    if (update({ ...store, removed: Array.from(new Set([...store.removed, pending.item.id])) })) {
      closeAdmin();
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploading(true);
    setFormError("");
    try {
      const dataUrl = await compressImage(file);
      setImageData(dataUrl);
      setImageUrl("");
    } catch {
      setFormError(copy.imageTooLarge);
    } finally {
      setUploading(false);
    }
  }

  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError(copy.nameRequired);
      return;
    }
    const normalized = normalizeLink(link);
    if (!normalized) {
      setFormError(copy.linkInvalid);
      return;
    }

    const source = imageData || imageUrl.trim();

    if (pending.type === "add") {
      const item: DreamStoreItem = {
        id: `d${Date.now().toString(36)}`,
        name: trimmedName,
        price: price.trim(),
        tag,
        link: normalized,
        image: source,
        note: note.trim(),
        addedAt: Date.now(),
      };
      if (update({ ...store, added: [...store.added, item] })) closeAdmin();
      return;
    }

    if (pending.type === "edit") {
      const current = pending.item.images[0]?.src ?? "";
      const patch: DreamPatch = {
        name: trimmedName,
        price: price.trim(),
        tag,
        link: normalized,
        // Avoid storing the same photo twice (added item + edit patch).
        image: source === current ? undefined : source,
        text: note.trim(),
      };
      if (update({ ...store, edits: { ...store.edits, [pending.item.id]: patch } })) closeAdmin();
    }
  }

  function open(item: DreamItem) {
    setImageIndex(0);
    setActive(item);
  }

  const editing = pending?.type === "edit";
  const previewSrc = imageData || imageUrl.trim();

  return (
    <div className="page-workspace page-dream">
      <header className="page-hero">
        <div className="container page-hero__inner">
          <div className="page-hero__copy">
            <p className="eyebrow">
              <span className="eyebrow__num">D1</span>
              {copy.label}
            </p>
            <h1 className="page-hero__title">{copy.title}</h1>
            <p className="lede page-hero__lede">{copy.lede}</p>
            <dl className="page-hero__chips">
              {copy.chips.map((chip) => (
                <div key={chip.k}>
                  <dt>{chip.k}</dt>
                  <dd>{chip.v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {items[0] ? (
            <div className="page-hero__aside">
              <div className="dream-plate">
                <span className="dream-plate__tag">WISHLIST</span>
                <span className="dream-plate__price">{items[0].price}</span>
                <span className="dream-plate__note">{items[0].name}</span>
                <span className="dream-plate__bar" aria-hidden="true" />
              </div>
            </div>
          ) : null}
        </div>
      </header>

      <section className="section" id="wishlist" aria-labelledby="wishlist-title">
        <div className="container">
          <h2 className="sr-only" id="wishlist-title">
            {copy.label}
          </h2>

          <div className="dream-bar">
            <div className="filters" role="group" aria-label={copy.label}>
              {TAG_ORDER.filter((id) => id === "all" || copy.filters.some((f) => f.id === id)).map(
                (id) => (
                  <button
                    key={id}
                    type="button"
                    className="filter"
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {copy.filters.find((f) => f.id === id)?.label ?? id}
                  </button>
                ),
              )}
              <span className="filters__count" aria-live="polite">
                {visible.length}
              </span>
            </div>

            <button type="button" className="wadd wadd--primary" onClick={startAdd}>
              <span aria-hidden="true">+</span>
              {copy.add}
            </button>
          </div>

          {visible.length === 0 ? (
            <p className="res__empty">{copy.empty}</p>
          ) : (
            <div className={`pgrid${visible.length === 1 ? " pgrid--single" : ""}`}>
              {visible.map((item, index) => (
                <Reveal key={item.id} delay={index * 60}>
                  <article className={`pcard${visible.length === 1 ? " pcard--wide" : ""}`}>
                    <button
                      type="button"
                      className="pcard__media"
                      onClick={() => open(item)}
                      aria-label={`${copy.view}: ${item.name}`}
                    >
                      {item.images[0] ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={item.images[0].src} alt={item.images[0].alt} loading="lazy" />
                      ) : (
                        <span className="pcard__placeholder" aria-hidden="true">
                          {item.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                      {item.badge ? <span className="pcard__badge">{item.badge}</span> : null}
                      {item.images.length > 1 ? (
                        <span className="pcard__count">
                          {item.images.length} <span aria-hidden="true">◍</span>
                        </span>
                      ) : null}
                    </button>

                    <div className="pcard__body">
                      <span className="pcard__tag">{item.tagLabel}</span>
                      <h3 className="pcard__name">{item.name}</h3>
                      {item.sub ? <p className="pcard__sub">{item.sub}</p> : null}
                      {item.price ? <p className="pcard__price">{item.price}</p> : null}
                      {item.priceNote ? <p className="pcard__pnote">{item.priceNote}</p> : null}

                      <div className="pcard__actions">
                        <button type="button" className="pcard__view" onClick={() => open(item)}>
                          {copy.view}
                        </button>
                        <a
                          className="pcard__buy"
                          href={item.link}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          {copy.buy}
                          <span aria-hidden="true">↗</span>
                        </a>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="pcard__edit"
                      onClick={() => startEdit(item)}
                      aria-label={`${copy.edit}: ${item.name}`}
                      title={copy.edit}
                    >
                      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                        <path
                          d="M4 20h4l10-10-4-4L4 16v4Zm12.7-12.7 1.6-1.6a1 1 0 0 0 0-1.4l-1.6-1.6a1 1 0 0 0-1.4 0l-1.6 1.6 3 3Z"
                          fill="currentColor"
                        />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className="pcard__del"
                      onClick={() => openAdmin({ type: "remove", item })}
                      aria-label={`${copy.remove}: ${item.name}`}
                      title={copy.remove}
                    >
                      ×
                    </button>
                  </article>
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>

      <dialog
        ref={dialogRef}
        className="pdialog"
        aria-label={active?.name ?? copy.title}
        onClose={() => setActive(null)}
        onClick={(event) => {
          if (event.target === dialogRef.current) setActive(null);
        }}
      >
        {active ? (
          <div className="pdialog__inner">
            <button
              type="button"
              className="pdialog__x"
              onClick={() => setActive(null)}
              aria-label={copy.view}
            >
              ×
            </button>

            <div className="pdialog__gallery">
              {active.images.length > 0 ? (
                <>
                  <a
                    className="pdialog__main"
                    href={active.images[imageIndex]?.src ?? active.images[0].src}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={active.images[imageIndex]?.src ?? active.images[0].src}
                      alt={active.images[imageIndex]?.alt ?? active.name}
                      loading="lazy"
                    />
                  </a>

                  {active.images.length > 1 ? (
                    <div className="pdialog__thumbs">
                      {active.images.map((img, index) => (
                        <button
                          key={img.src}
                          type="button"
                          className="pdialog__thumb"
                          aria-current={index === imageIndex}
                          aria-label={img.alt}
                          onClick={() => setImageIndex(index)}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={img.src} alt="" loading="lazy" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <p className="pdialog__hint">{copy.galleryHint}</p>
                </>
              ) : (
                <div className="pdialog__main pdialog__main--empty" aria-hidden="true">
                  {active.name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <div className="pdialog__info">
              {active.badge ? <span className="pdialog__badge">{active.badge}</span> : null}
              <h3 className="pdialog__name">{active.name}</h3>
              {active.sub ? <p className="pdialog__sub">{active.sub}</p> : null}
              {active.price ? <p className="pdialog__price">{active.price}</p> : null}
              {active.priceNote ? <p className="pdialog__pnote">{active.priceNote}</p> : null}
              {active.shop ? (
                <p className="pdialog__shop">
                  {active.brand} · {active.shop}
                </p>
              ) : null}

              {active.specs.length > 0 ? (
                <>
                  <h4 className="pdialog__h">{copy.specsTitle}</h4>
                  <ul className="pdialog__specs">
                    {active.specs.map((spec) => (
                      <li key={spec}>{spec}</li>
                    ))}
                  </ul>
                </>
              ) : null}

              {active.why ? (
                <>
                  <h4 className="pdialog__h">{copy.whyTitle}</h4>
                  <p className="pdialog__text">{active.why}</p>
                </>
              ) : null}

              {active.note ? (
                <>
                  <h4 className="pdialog__h">{copy.noteTitle}</h4>
                  <p className="pdialog__text pdialog__text--warn">{active.note}</p>
                </>
              ) : null}

              <div className="pdialog__actions">
                <a
                  className="pdialog__buy"
                  href={active.link}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {copy.open}
                  <span aria-hidden="true">↗</span>
                </a>
                <button type="button" className="pdialog__edit" onClick={() => startEdit(active)}>
                  {copy.edit}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </dialog>

      <dialog
        ref={adminRef}
        className="wdialog"
        aria-label={step === "pin" ? pins.pinTitle : editing ? copy.editTitle : copy.addTitle}
        onClose={closeAdmin}
        onClick={(event) => {
          if (event.target === adminRef.current) closeAdmin();
        }}
      >
        {pending ? (
          <>
            <div className="wdialog__head">
              <h3 className="wdialog__title">
                {step === "pin" ? pins.pinTitle : editing ? copy.editTitle : copy.addTitle}
              </h3>
              <button
                type="button"
                className="wdialog__x"
                onClick={closeAdmin}
                aria-label={pins.cancel}
              >
                ×
              </button>
            </div>

            {step === "pin" ? (
              <form onSubmit={submitPin}>
                <div className="wdialog__body">
                  <p className="hint">{pins.pinHint}</p>
                  {pending.type === "remove" ? (
                    <p className="wdialog__target">
                      <strong>{pending.item.name}</strong>
                      <span>{copy.removeHint}</span>
                    </p>
                  ) : null}
                  {pending.type === "edit" ? (
                    <p className="wdialog__target">
                      <strong>{pending.item.name}</strong>
                    </p>
                  ) : null}

                  <div className="field">
                    <label htmlFor="dream-pin">{pins.pinLabel}</label>
                    <input
                      id="dream-pin"
                      ref={pinRef}
                      className="pin-input"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={pin}
                      onChange={(event) =>
                        setPin(event.target.value.replace(/\D/g, "").slice(0, 6))
                      }
                      placeholder="••••••"
                    />
                  </div>

                  {pinError ? (
                    <p className="err" role="alert">
                      {pinError}
                    </p>
                  ) : null}
                  {locked ? (
                    <p className="hint">{pins.pinLocked.replace("{s}", String(lockedFor))}</p>
                  ) : null}
                </div>

                <div className="wdialog__foot">
                  <button type="button" className="btn-n" onClick={closeAdmin}>
                    {pins.cancel}
                  </button>
                  <button
                    type="submit"
                    className="btn-n btn-n--primary"
                    disabled={pin.length !== 6 || locked}
                  >
                    {pins.pinSubmit}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={submitForm}>
                <div className="wdialog__body">
                  <div className="field">
                    <label htmlFor="dream-name">{copy.nameLabel}</label>
                    <input
                      id="dream-name"
                      ref={nameRef}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder={copy.namePlaceholder}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="dream-price">{copy.priceLabel}</label>
                    <input
                      id="dream-price"
                      value={price}
                      onChange={(event) => setPrice(event.target.value)}
                      placeholder={copy.pricePlaceholder}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="dream-tag">{copy.tagFieldLabel}</label>
                    <select
                      id="dream-tag"
                      value={tag}
                      onChange={(event) => setTag(event.target.value)}
                    >
                      {copy.filters
                        .filter((f) => f.id !== "all")
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="dream-link">{copy.linkLabel}</label>
                    <input
                      id="dream-link"
                      value={link}
                      onChange={(event) => setLink(event.target.value)}
                      placeholder={copy.linkPlaceholder}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  </div>

                  <div className="field">
                    <span className="field__label">{copy.upload}</span>
                    {previewSrc ? (
                      <div className="upload__preview">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={previewSrc} alt="" />
                        <button
                          type="button"
                          className="upload__remove"
                          onClick={() => {
                            setImageData("");
                            setImageUrl("");
                          }}
                        >
                          {copy.removeImage}
                        </button>
                      </div>
                    ) : null}
                    <div className="upload__row">
                      <label className="upload__btn">
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={onFile}
                        />
                        <span aria-hidden="true">↑</span>
                        {uploading ? copy.uploading : copy.upload}
                      </label>
                      <span className="upload__hint">{copy.uploadHint}</span>
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="dream-image">{copy.imageLabel}</label>
                    <input
                      id="dream-image"
                      value={imageUrl}
                      onChange={(event) => {
                        setImageUrl(event.target.value);
                        if (event.target.value) setImageData("");
                      }}
                      placeholder={copy.imagePlaceholder}
                      spellCheck={false}
                      autoComplete="off"
                    />
                    <span className="upload__hint">{copy.imageOr}</span>
                  </div>

                  <div className="field">
                    <label htmlFor="dream-note">{copy.noteLabel}</label>
                    <textarea
                      id="dream-note"
                      className="field__area"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder={copy.notePlaceholder}
                      rows={3}
                    />
                  </div>

                  {formError ? (
                    <p className="err" role="alert">
                      {formError}
                    </p>
                  ) : null}

                  {editing ? null : <p className="hint">{copy.localNote}</p>}
                </div>

                <div className="wdialog__foot">
                  <div className="wdialog__actions">
                    <button type="button" className="btn-n" onClick={closeAdmin}>
                      {pins.cancel}
                    </button>
                    <button type="submit" className="btn-n btn-n--primary" disabled={uploading}>
                      {editing ? copy.save : copy.submit}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </>
        ) : null}
      </dialog>
    </div>
  );
}

function applyEdit(item: DreamItem, patch: DreamPatch | undefined, tagLabel: (id: string) => string): DreamItem {
  if (!patch) return item;
  const next: DreamItem = { ...item };

  if (patch.name) next.name = patch.name;
  if (patch.price !== undefined) next.price = patch.price;
  if (patch.link) next.link = patch.link;
  if (patch.tag) {
    next.tag = patch.tag;
    next.tagLabel = tagLabel(patch.tag);
  }
  if (patch.text !== undefined) next.why = patch.text;
  if (patch.image !== undefined) {
    next.images = patch.image ? [{ src: patch.image, alt: next.name }] : [];
  }

  return next;
}

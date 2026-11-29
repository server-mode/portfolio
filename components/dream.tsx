"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Reveal from "./reveal";
import { useLang } from "./lang-context";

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

export default function Dream() {
  const { t } = useLang();
  const copy = t.dream;

  const items = useMemo<DreamItem[]>(
    () => copy.items.map((item) => ({ ...item, images: [...item.images], specs: [...item.specs] })),
    [copy.items],
  );

  const [filter, setFilter] = useState("all");
  const [active, setActive] = useState<DreamItem | null>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const visible = filter === "all" ? items : items.filter((item) => item.tag === filter);

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (active && !element.open) element.showModal();
    if (!active && element.open) element.close();
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [active]);

  function open(item: DreamItem) {
    setImageIndex(0);
    setActive(item);
  }

  function close() {
    setActive(null);
  }

  return (
    <div className="page-shop">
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

          <div className="page-hero__aside">
            <div className="shop-plate" aria-hidden="true">
              <span className="shop-plate__tag">WISHLIST</span>
              <span className="shop-plate__price">$1,699</span>
              <span className="shop-plate__note">ThinkPad X210Ai</span>
              <span className="shop-plate__bar" />
            </div>
          </div>
        </div>
      </header>

      <section className="section" id="wishlist" aria-labelledby="wishlist-title">
        <div className="container">
          <h2 className="sr-only" id="wishlist-title">
            {copy.label}
          </h2>

          <div className="filters" role="group" aria-label={copy.label}>
            {TAG_ORDER.filter((tag) => tag === "all" || copy.filters.some((f) => f.id === tag)).map(
              (tag) => (
                <button
                  key={tag}
                  type="button"
                  className="filter"
                  aria-pressed={filter === tag}
                  onClick={() => setFilter(tag)}
                >
                  {copy.filters.find((f) => f.id === tag)?.label ?? tag}
                </button>
              ),
            )}
            <span className="filters__count" aria-live="polite">
              {visible.length}
            </span>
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
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.images[0].src} alt={item.images[0].alt} loading="lazy" />
                      <span className="pcard__badge">{item.badge}</span>
                      <span className="pcard__count">
                        {item.images.length} <span aria-hidden="true">◍</span>
                      </span>
                    </button>

                    <div className="pcard__body">
                      <span className="pcard__tag">{item.tagLabel}</span>
                      <h3 className="pcard__name">{item.name}</h3>
                      <p className="pcard__sub">{item.sub}</p>
                      <p className="pcard__price">{item.price}</p>
                      <p className="pcard__pnote">{item.priceNote}</p>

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
        onClose={close}
        onClick={(event) => {
          if (event.target === dialogRef.current) close();
        }}
      >
        {active ? (
          <div className="pdialog__inner">
            <button type="button" className="pdialog__x" onClick={close} aria-label={copy.view}>
              ×
            </button>

            <div className="pdialog__gallery">
              <a
                className="pdialog__main"
                href={active.images[imageIndex].src}
                target="_blank"
                rel="noreferrer noopener"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={active.images[imageIndex].src}
                  alt={active.images[imageIndex].alt}
                  loading="lazy"
                />
              </a>

              <div className="pdialog__thumbs">
                {active.images.map((image, index) => (
                  <button
                    key={image.src}
                    type="button"
                    className="pdialog__thumb"
                    aria-current={index === imageIndex}
                    aria-label={image.alt}
                    onClick={() => setImageIndex(index)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={image.src} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
              <p className="pdialog__hint">{copy.galleryHint}</p>
            </div>

            <div className="pdialog__info">
              <span className="pdialog__badge">{active.badge}</span>
              <h3 className="pdialog__name">{active.name}</h3>
              <p className="pdialog__sub">{active.sub}</p>
              <p className="pdialog__price">{active.price}</p>
              <p className="pdialog__pnote">{active.priceNote}</p>
              <p className="pdialog__shop">
                {active.brand} · {active.shop}
              </p>

              <h4 className="pdialog__h">{copy.specsTitle}</h4>
              <ul className="pdialog__specs">
                {active.specs.map((spec) => (
                  <li key={spec}>{spec}</li>
                ))}
              </ul>

              <h4 className="pdialog__h">{copy.whyTitle}</h4>
              <p className="pdialog__text">{active.why}</p>

              <h4 className="pdialog__h">{copy.noteTitle}</h4>
              <p className="pdialog__text pdialog__text--warn">{active.note}</p>

              <a
                className="pdialog__buy"
                href={active.link}
                target="_blank"
                rel="noreferrer noopener"
              >
                {copy.open}
                <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}

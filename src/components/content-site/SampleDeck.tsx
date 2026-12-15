"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, PencilLine } from "lucide-react";

const brands = ["Ridgeline", "Sunfold", "Bluefern"];
const slides = [
  ["Start", "early."],
  ["Pack", "light."],
  ["A day in", "the wild."],
  ["Read", "the trail."],
  ["Leave no", "trace."],
];

export function SampleDeck() {
  const [brand, setBrand] = useState(brands[0]);
  const [headline, setHeadline] = useState(slides[2][0]);
  const strip = useRef<HTMLOListElement>(null);
  const title = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const list = strip.current!;
    list.scrollTo({ left: (list.scrollWidth - list.clientWidth) / 2, behavior: "instant" });
  }, []);

  function move(step: number) {
    const list = strip.current!;
    const distance = list.children[1].getBoundingClientRect().left - list.children[0].getBoundingClientRect().left;
    const end = list.scrollWidth - list.clientWidth;
    if (step > 0 && list.scrollLeft >= end - 1) list.scrollTo({ left: 0 });
    else if (step < 0 && list.scrollLeft <= 1) list.scrollTo({ left: end });
    else list.scrollBy({ left: step * distance });
  }

  return (
    <section className="mc-demo" aria-labelledby="mc-deck" data-brand={brand}>
      <ol className="mc-strip" ref={strip} aria-label="Sample slides" tabIndex={0}>
        {slides.map(([first, second], index) => (
          <li key={first}>
            <div className="mc-poster" style={{ backgroundImage: `url(/content-site/slide-0${index + 1}.svg)` }}>
              <div className="mc-folio"><span>{brand}</span><span>0{index + 1} / 05</span></div>
              <div className="mc-headline">
                {index === 2 ? (
                  <input ref={title} value={headline} aria-label="Edit the sample headline" maxLength={12}
                    style={{ fontSize: `${Math.min(1, 8 / Math.max(1, headline.length))}em` }}
                    onChange={e => setHeadline(e.target.value)}
                    onFocus={e => e.target.select()}
                    onBlur={() => { if (!headline.trim()) setHeadline(first); }} />
                ) : <>{first}<br /></>}
                {second}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div className="mc-tools">
        <fieldset>
          <legend>Sample brand</legend>
          {brands.map(name => (
            <label key={name} data-brand={name}>
              <input type="radio" name="brand" checked={brand === name} onChange={() => setBrand(name)} />
              <span>{name === brand && <Check size={13} strokeWidth={3} aria-hidden />}</span>
              {name}
            </label>
          ))}
        </fieldset>
        <div className="mc-step">
          <button aria-label="Previous slide" onClick={() => move(-1)}><ArrowLeft /></button>
          <button aria-label="Next slide" onClick={() => move(1)}><ArrowRight /></button>
        </div>
      </div>
      <div className="mc-copy">
        <div><h2 id="mc-deck">One deck, any client.</h2><p>Change the brand and every slide follows.</p></div>
        <div>
          <h2>Keep control.</h2>
          <p>Click a line, change the text, export again. Every word stays editable.</p>
          <button onClick={() => { title.current?.focus(); title.current?.select(); }}>
            <PencilLine size={16} aria-hidden /> Edit the sample headline
          </button>
        </div>
      </div>
    </section>
  );
}

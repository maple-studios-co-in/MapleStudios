export function fadeStops(a, product) {
  return product
    ? [
        [0, a],
        [0.38, a * 0.94],
        [0.54, 0],
      ]
    : [
        [0, a],
        [0.28, a * 0.92],
        [0.46, a * 0.63],
        [0.72, 0],
        [1, 0],
      ];
}
export function canLayer(s) {
  return (
    s.type !== "video" &&
    !s.spec &&
    !s.button &&
    !["collage", "keyword", "compare", "list", "testimonial", "steps"].includes(s.layout ?? "")
  );
}
export function startComposition(s) {
  const picture = !!s.assetId;
  return {
    heading: { x: 6, y: picture ? 58 : 18, width: 88, size: picture ? 110 : 136 },
    body: { x: 6, y: picture ? 82 : 67, width: 86, size: 51 },
    align: "left",
    shade: picture ? "bottom" : "none",
    photo: { zoom: 100, x: 50, y: 50, opacity: 91 },
    strokes: [],
    weight: 8,
    showBrand: true,
  };
}
export function composeLayers(s, index, total, media, measure) {
  const layers = s.layers;
  if (!layers || !canLayer(s)) return null;
  const { shade, photo, align } = layers;
  const W = 1080,
    H = 1350,
    X = (v) => Math.round((v * W) / 100),
    Y = (v) => Math.round((v * H) / 100);
  const ops = [{ op: "fill", color: s.background }];
  if (media) {
    ops.push({
      op: "image",
      mode: "cover",
      x: -X(((photo.zoom - 100) * photo.x) / 100),
      y: -Y(((photo.zoom - 100) * photo.y) / 100),
      width: X(photo.zoom),
      height: Y(photo.zoom) - (layers.captionBand ? Y(24) : 0),
    });
    if (shade !== "none") {
      const a = photo.opacity / 100;
      ops.push({
        op: "fade",
        color: s.background,
        solid: shade,
        x: 0,
        y: 0,
        width: W,
        height: H,
        stops: fadeStops(a, layers.treatment === "product"),
      });
    }
  }
  const accent = s.accent && s.accent !== s.background ? s.accent : s.textColor;
  if(media && layers.captionBand) {
    ops.push({op:"rect",x:0,y:Y(68),width:W,height:H-Y(68),color:s.background});
    ops.push({op:"rect",x:X(6),y:Y(68),width:X(11),height:9,color:accent});
  }
  const art = layers.artwork;
  if (art) {
    const palette = { ink: s.textColor, paper: s.background, accent };
    for (const path of art.paths) {
      const commands = path.commands.map(([op, ...coords]) => [
        op,
        ...coords.map((n, i) => (i % 2 === 0 ? X(art.x + (n * art.width) / 100) : Y(art.y + (n * art.height) / 100))),
      ]);
      ops.push({
        op: "shape",
        color: palette[path.ink],
        opacity: 1,
        ...(path.weight ? { weight: path.weight } : {}),
        commands,
      });
    }
  }
  for (const stroke of layers.strokes)
    ops.push({
      op: "shape",
      weight: layers.weight,
      opacity: 1,
      color: accent,
      commands: stroke.map(([x, y], i) => [i === 0 ? "M" : "L", X(x), Y(y)]),
    });
  const treatment = layers.treatment;
  // Maple's own slides carry no brand name of their own. One that asks for the mark is signed with Maple's mark and name; a slide made
  // for a brand never is, whatever it asks for.
  const signed = !!layers.mark && s.brand === undefined,
    brand = signed ? "Maple Studios" : s.brand?.trim(),
    top = layers.showBrand ? 132 : 27;
  if (layers.showBrand) {
    const name = brand || "",
      counter = String(index + 1).padStart(2, "0") + " / " + String(total).padStart(2, "0");
    const badge = (text, right) => {
      let size = right ? 29 : 34;
      while (size > 20 && measure.width(text, size, 700, "display") > 745) size--;
      const w = Math.ceil(measure.width(text, size, 700, "display")) + 44,
        x = right ? W - 56 - w : signed ? 132 : 56;
      if (media)
        ops.push({ op: "pill", x, y: 46, width: w, height: 66, radius: 33, color: s.background, filled: true });
      ops.push({
        op: "text",
        text,
        x: media ? x + 22 : right ? x + 44 : x,
        y: 79,
        size,
        weight: 700,
        baseline: "middle",
        align: "left",
        color: s.textColor,
        family: "display",
        role: "chrome",
        part: 0,
      });
    };
    // Keep decoration outside the editable frames and away from photos.
    if (!layers.masthead && !media && treatment === "guide") {
      ops.push(
        { op: "rect", x: 65, y: 118, width: 950, height: 3, color: s.textColor },
        { op: "rect", x: 65, y: 114, width: Math.round((950 * (index + 1)) / total), height: 10, color: accent },
      );
    }
    if (!layers.masthead && !media && treatment === "poster") {
      ops.push({ op: "rect", x: 0, y: 0, width: 14, height: H, color: accent });
    }
    if (!layers.masthead && !media && treatment === "folio") {
      ops.push({ op: "rect", x: signed ? 56 : 72, y: signed ? 124 : 120, width: 96, height: 3, color: accent });
    }
    if (layers.masthead) {
      const label = treatment==="folio" ? name : name.toUpperCase();
      let size=treatment==="folio"?35:27;
      while(size>16 && measure.width(label,size,700,"display")>740)size--;
      if(measure.width(label,size,700,"display")>740)throw Error("Shorten the brand name to fit the masthead.");
      // A narrow solid band keeps the identity readable even over a high-detail shot.
      ops.push({op:"rect",x:0,y:0,width:W,height:104,color:s.background});
      const type={op:"text",y:53,weight:700,baseline:"middle",color:s.textColor,family:"display",role:"chrome",part:0};
      if(signed)ops.push({op:"logo",x:65,y:20,size:64});
      if(label)ops.push({...type,text:label,size,x:signed?147:65,align:"left"});
      ops.push({...type,text:counter,size:26,x:1015,align:"right"});
      ops.push({op:"rect",x:65,y:97,width:950,height:2,color:s.textColor},
        {op:"rect",x:65,y:94,width:Math.round(950*(index+1)/total),height:8,color:accent});
    } else {
      if (signed) ops.push({ op: "logo", x: 56, y: media ? 49 : 46, size: 60 });
      if (name) badge(name, false);
      badge(counter, true);
    }
  }
  const entries = ["heading", "body"].filter((key) => s[key].trim()).sort((a, b) => layers[a].y - layers[b].y);
  const boxes = entries.map((key) => {
    const box = layers[key],
      left = X(box.x),
      width = X(Math.min(98 - box.x, box.width));
    return { key, left, width, y: Math.max(Y(box.y), top), size: box.size };
  });
  for (const [i, { key, left, width, y, size }] of boxes.entries()) {
    const next = boxes[i + 1];
    const bottom = next && next.left < left + width && next.left + next.width > left ? next.y - 24 : H - 36;
    const heading = key === "heading",
      value = heading && s.headingCase === "upper" ? s.heading.toUpperCase() : s[key];
    const family = heading ? "display" : "slide",
      weight = heading ? (layers.headingWeight ?? (treatment === "folio" ? 400 : 800)) : 400;
    const min = heading ? 48 : 32;
    let fitted = false;
    for (let px = size; px >= min; px--) {
      // The canvas wrapper can split a word. Try smaller whole-word lines first.
      if (px > min && value.split(/\s+/).some((word) => measure.width(word, px, weight, family) > width)) continue;
      const lines = measure.wrap(value, width, px, weight, family);
      const step = Math.ceil(
        px *
          (heading
            ? layers.leading
              ? layers.leading / 100
              : treatment === "poster"
                ? 0.98
                : treatment === "folio"
                  ? 1.1
                  : 1.04
            : 1.22),
      );
      if (step * lines.length > bottom - y || lines.some((line) => measure.width(line, px, weight, family) > width + 1))
        continue;
      const x = align === "left" ? left : align === "right" ? left + width : left + width / 2;
      lines.forEach((line, n) =>
        ops.push({
          op: "text",
          text: line,
          x,
          y: y + step * n,
          size: px,
          weight,
          baseline: "top",
          align,
          color: s.textColor,
          family,
          role: key,
          part: 0,
        }),
      );
      fitted = true;
      break;
    }
    if (!fitted) throw new Error("Make more room for the " + key + " layer or shorten the text.");
  }
  return { layout: s.layout ?? "editorial", ops };
}

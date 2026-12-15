import type {StyleProfile} from './studio-styles.js';
/**
 * Maple's built-in carousel styles. Each is a complete pack: palette and type (tokens), panel shape and accent
 * treatment (tokens), image art direction and favoured layouts (pack), written guidance, and three example slides.
 * The full-bleed layouts are held to the standard of the owner's reference deck of 6 December 2026: nothing on the
 * slide but a very large name, one line of benefit, one spec line and a button, on an image that fills the frame.
 * The standard is taken from that deck; its palette, wording and artwork are not.
 * Original work: the names, palettes and wording are Maple's own. Example copy is synthetic and states no facts.
 * The four styles that existed before the library keep their IDs, revision and colours, so saved decks and
 * project defaults that name them are unaffected.
 */
type Pack=NonNullable<StyleProfile['pack']>;
type Example=StyleProfile['examples'][number];
const style=(id:string,name:string,tokens:StyleProfile['tokens'],pack:Omit<Pack,'references'>,markdown:string,examples:Example[]):StyleProfile=>({id,name,revision:1,active:true,markdown,tokens,pack:{...pack,references:[]},examples});

export const mapleEditorial=style('maple-editorial','Maple Editorial',
 {background:'#F5E8EC',foreground:'#321F2B',accent:'#8D425F',font:'sans',footer:'Maple Studios',panelShape:'curve',accentStyle:'both',surface:'rich',photoTone:'deep'},
 {summary:'Warm rose and plum, generous margins, one calm idea per slide.',
  art:{framing:'One clear subject, slightly off-centre, with wide calm space around it. Eye-level or a gentle three-quarter view.',lighting:'Soft window light from one side, low contrast, warm shadows.',motifs:'Open notebooks, ceramic cups, linen, dried flowers, rose and plum paper backdrops.',avoid:'Busy desks, neon colour, hard flash, crowds, anything glossy or corporate.'},
  layouts:['headline','panel-bottom','panel-left','list','compare','cta']},
 '# Maple Editorial\nUse warm rose backgrounds, dark plum typography and restrained rose accents. Give every slide generous margins and one clear idea. Vary the rhythm between headline, list, comparison and image slides. Name Maple on the opening and closing slides. Write concise, useful copy without invented statistics or quotations. A headline slide can emphasize original copy; a testimonial slide is only for a sourced quotation.',
 [{heading:'Make room for a clearer idea',body:'Lead with one useful thought and leave it room to breathe.',visualPrompt:'',layout:'headline'},
  {heading:'The quiet desk',body:'A calmer place to think.',spec:'Synthetic example · no product claims',button:'See how',visualPrompt:'A ceramic cup and an open notebook on linen by a window, soft side light, rose paper backdrop, subject on the right.',layout:'panel-left'},
  {heading:'Three habits worth keeping',body:'Write it down before you discuss it\nDecide who owns it\nLook at it again on Friday',visualPrompt:'',layout:'list'}]);

const retro=style('maple-retro-editorial','Retro Editorial',
 {background:'#FFF3D3',foreground:'#321F2B',accent:'#741A14',font:'sans',footer:'maplestudios.ai',panelShape:'straight',accentStyle:'button',surface:'rich',photoTone:'deep'},
 {summary:'Cream paper and maroon, like a well-kept print annual. Photographs are set on deep maroon.',
  art:{framing:'A large outlined illustration of one object or figure, cropped boldly, with a flat cast shadow.',lighting:'Flat print lighting: no gradients, one offset shadow shape.',motifs:'Thick ink outlines, halftone dots, maroon and rose spot colour on cream paper, simple geometric props.',avoid:'Photographic realism, soft gradients, glossy 3D, more than three colours.'},
  layouts:['panel-bottom','overlay-left','band-top','overlay-right','headline','list','stat','cta']},
 'Cream paper canvas, compact upper-left editorial copy, large outlined retro illustration with maroon and rose accents, intentional cast shadows and generous whitespace. One idea per slide. Preserve factual qualifications. Art direction inspired by supplied Style 1; renderer layouts remain editable standard layouts.',
 [{heading:'Old tools, new habits',body:'One object, one idea, one spot colour.',visualPrompt:'An outlined retro illustration of a rotary telephone with a maroon cast shadow on cream paper, subject in the upper half.',layout:'panel-bottom'},
  {heading:'Start with the boring part',body:'List the steps as they really happen\nCross out the ones nobody needs\nKeep the rest in one place',visualPrompt:'',layout:'list'},
  {heading:'The filing cabinet',body:'Everything in its drawer.',button:'Open it',visualPrompt:'An outlined illustration of a filing cabinet with one open drawer, halftone shading, maroon and rose on cream, subject on the left.',layout:'overlay-right'}]);

const cinematic=style('maple-cinematic-caption','Cinematic Big Caption',
 {background:'#200906',foreground:'#FFF3D3',accent:'#D6847E',font:'sans',footer:'maplestudios.ai',panelShape:'straight',accentStyle:'both',headingCase:'upper',surface:'rich'},
 {summary:'Dark maroon atmosphere with oversized cream captions, like a film still with a title card.',
  art:{framing:'Wide cinematic framing with the subject in the upper two thirds, strong depth, shallow focus.',lighting:'Low-key practical light, one warm source, deep maroon shadows, a little haze.',motifs:'Silhouettes, doorways, desk lamps, rain on glass, warm highlights against dark maroon.',avoid:'Flat daylight, white backgrounds, cheerful stock poses, visible faces in close-up.'},
  layouts:['overlay-left','panel-bottom','band-top','stat','headline','cta']},
 'Dark maroon atmospheric imagery, oversized cream headline, maroon secondary label and restrained rose badge accents. Keep the focal subject readable and type separate from generated imagery. Preserve qualifiers. Art direction inspired by supplied Style 2; standard layouts do not reproduce the exact condensed font or badge geometry.',
 [{heading:'The last light in the office',body:'What the late hours are really spent on.',button:'Keep going',visualPrompt:'A single desk lamp lighting an empty office at night, deep maroon shadows, haze, subject in the upper half.',layout:'panel-bottom'},
  {heading:'One decision changes the week',body:'Synthetic style example: a large caption on a dark, quiet slide.',visualPrompt:'',layout:'headline'},
  {heading:'Before the meeting',body:'Know what you are asking for.',visualPrompt:'A silhouette in a doorway with warm light behind, dark maroon interior, subject in the lower half.',layout:'band-top'}]);

const minimal=style('maple-minimal-explainer','Minimal Explainer',
 {background:'#FAF8F5',foreground:'#231F20',accent:'#741A14',font:'sans',footer:'maplestudios.ai',panelShape:'straight',accentStyle:'benefit',surface:'soft'},
 {summary:'Near-white canvas, black type, one soft object or simple diagram, and a single maroon accent.',
  art:{framing:'One soft 3D object or a plain diagram, centred in its area, floating on an empty near-white ground.',lighting:'Even studio light, very soft contact shadow, no colour cast.',motifs:'Matte clay-like objects, simple cards and arrows, thin grey rules, one maroon detail.',avoid:'Texture, photography, busy backgrounds, more than one accent colour, decorative flourishes.'},
  layouts:['headline','list','compare','stat','panel-right','cta']},
 'Near-white canvas, centered bold black headings with quiet grey secondary copy, soft 3D hero object, structured UI cards and simple diagrams, restrained maroon accents and generous whitespace. Use supplied assets when possible. Art direction inspired by supplied Style 3; exact custom diagrams remain an editing step.',
 [{heading:'What changes, and what does not',body:'Changes\nWho does the first draft\nHow long it takes\n\nStays\nWho decides\nWho signs it off',visualPrompt:'',layout:'compare'},
  {heading:'How the hand-off works',body:'Name the step, show it once.',visualPrompt:'A matte clay-like envelope passing between two simple cards on a near-white ground, one maroon detail, subject on the left.',layout:'panel-right'},
  {heading:'Four parts, in order',body:'The request\nThe draft\nThe check\nThe decision',visualPrompt:'',layout:'list'}]);

/** The styles that existed before the library, kept under their original export name. */
export const referenceStyles:StyleProfile[]=[retro,cinematic,minimal];

const added:StyleProfile[]=[
 style('maple-bold-signal','Bold Signal',
  {background:'#1B2CC1',foreground:'#FFFFFF',accent:'#FFD84D',font:'sans',footer:'maplestudios.ai',panelShape:'slant',accentStyle:'both',headingCase:'upper',surface:'rich'},
  {summary:'Saturated cobalt with a signal-yellow accent and capital headlines. Loud, simple and fast to read.',
   art:{framing:'One object or gesture shot straight on and cropped tight, filling its side of the frame.',lighting:'Hard directional light with a crisp graphic shadow on a saturated colour-gradient backdrop.',motifs:'Colour-blocked backdrops in cobalt, violet and yellow, bold geometric props, strong diagonals.',avoid:'Pastels, muted tones, soft focus, clutter, small scattered objects.'},
   layouts:['headline','overlay-left','panel-left','stat','list','compare','cta']},
  '# Bold Signal\nSaturated cobalt panels, white capital headlines and one signal-yellow accent. Use it when a carousel has to stop the scroll: short lines, big numbers, hard contrasts. Images are colour-blocked studio shots with hard light and a graphic shadow. One idea per slide and no more than two lines of support. Keep qualifiers even when the headline is short.',
  [{heading:'Say it in six words',body:'Then prove it on the next slide.',button:'Swipe',visualPrompt:'A megaphone shot straight on against a cobalt-to-violet gradient, hard light, crisp shadow, subject on the right.',layout:'panel-left'},
   {heading:'One',body:'idea per slide. Synthetic style example, not a statistic.',visualPrompt:'',layout:'stat'},
   {heading:'Cut these first',body:'The second adjective\nThe warm-up sentence\nThe summary of the summary',visualPrompt:'',layout:'list'}]),
 style('maple-soft-pastel','Soft Pastel',
  {background:'#FDF1EC',foreground:'#3B2F3A',accent:'#A84864',font:'sans',footer:'maplestudios.ai',panelShape:'arch',accentStyle:'benefit',surface:'rich'},
  {summary:'Peach cream, rounded shapes and diffused daylight. Gentle, friendly and unhurried.',
   art:{framing:'One or two rounded objects with plenty of air, seen from slightly above.',lighting:'Diffused daylight, very soft shadows, a faint warm glow.',motifs:'Pastel paper backdrops in peach, lilac and mint, rounded ceramics, soft fabric, small plants.',avoid:'Hard shadows, black backgrounds, sharp angles, saturated primaries.'},
   layouts:['panel-right','panel-corner','headline','list','testimonial','cta']},
  '# Soft Pastel\nPeach cream panels, plum type and a soft berry accent. Shapes are rounded and the light is diffused. Use it for reassuring, practical carousels: how to start, what to expect, small routines. Write in short, kind sentences. Images are pastel still lifes with soft shadows. The button is outlined, never filled, to keep the page quiet.',
  [{heading:'A slower morning',body:'Ten minutes that set up the day.',spec:'Synthetic example',button:'Read on',visualPrompt:'Rounded ceramic cup and a small plant on peach paper, diffused daylight, lilac backdrop, subject on the left.',layout:'panel-right'},
   {heading:'Three small things to try',body:'Open the window first\nWrite one line before email\nLeave the phone in another room',visualPrompt:'',layout:'list'},
   {heading:'Start smaller than you think',body:'One change this week is enough.',visualPrompt:'',layout:'headline'}]),
 style('maple-night-neon','Night Neon',
  {background:'#0D0B1E',foreground:'#F2F0FF',accent:'#3DF2C4',font:'sans',footer:'maplestudios.ai',panelShape:'slant',accentStyle:'both',surface:'rich'},
  {summary:'Deep indigo night with a mint neon accent and rim-lit subjects.',
   art:{framing:'A single subject at night, medium distance, with reflections leading into the frame.',lighting:'Coloured rim light in magenta and cyan, deep indigo shadows, glow on wet surfaces.',motifs:'Empty streets, glass and chrome, glowing screens seen from behind, rain reflections.',avoid:'Daylight, beige interiors, flat lighting, readable signage or screen text.'},
   layouts:['overlay-left','overlay-right','panel-bottom','stat','list','headline','cta']},
  '# Night Neon\nDeep indigo panels, pale lilac type and one mint neon accent. Use it for technology, late-shift and behind-the-scenes stories. Images are night scenes with coloured rim light and reflections; signs and screens never carry readable text. Keep copy direct and a little dry. Numbers look good here, so use the big-number slide when a figure has a source.',
  [{heading:'After the dashboards go dark',body:'What still runs while you sleep.',button:'Look inside',visualPrompt:'A server corridor at night with magenta and cyan rim light and a wet reflective floor, subject on the right.',layout:'overlay-left'},
   {heading:'What the night shift checks',body:'The queue that never empties\nThe alert nobody owns\nThe report sent to no one',visualPrompt:'',layout:'list'},
   {heading:'Quiet systems are designed, not lucky',body:'Synthetic style example for a statement slide.',visualPrompt:'',layout:'headline'}]),
 style('maple-paper-craft','Paper Craft',
  {background:'#F4EBDD',foreground:'#2E2A25',accent:'#A63D25',font:'serif',footer:'maplestudios.ai',panelShape:'curve',accentStyle:'button',surface:'rich'},
  {summary:'Cut-paper collage on kraft cream with a terracotta accent and a serif voice.',
   art:{framing:'A scene built from layered cut paper, seen straight on like a shadow box.',lighting:'Soft top light so every paper layer casts a short real shadow.',motifs:'Torn and scissor-cut edges, kraft, terracotta and sage paper, simple folded shapes.',avoid:'Photographs of real places, glossy surfaces, digital gradients, fine realistic detail.'},
   layouts:['panel-right','headline','list','testimonial','compare','cta']},
  '# Paper Craft\nKraft cream panels, warm charcoal serif type and a terracotta accent. Everything looks handmade: images are cut-paper collages with real layered shadows. Use it for stories, how-we-made-it posts and anything that should feel personal. Write in full sentences and let the serif carry them. Keep slides uncrowded so the paper texture can be seen.',
  [{heading:'Made by hand, on purpose',body:'Why the slow way suits this work.',button:'See the steps',visualPrompt:'A cut-paper workshop scene in kraft, terracotta and sage with layered shadows, subject on the left.',layout:'panel-right'},
   {heading:'How a piece comes together',body:'Sketch it small\nCut the large shapes first\nAdd detail only where the eye lands',visualPrompt:'',layout:'list'},
   {heading:'It felt like someone had thought about us.',body:'Synthetic example of a testimonial slide',visualPrompt:'',layout:'testimonial'}]),
 style('maple-clean-corporate','Clean Corporate',
  {background:'#FFFFFF',foreground:'#14213D',accent:'#1F5FBF',font:'sans',footer:'maplestudios.ai',panelShape:'straight',accentStyle:'button',surface:'soft'},
  {summary:'White space, navy type and a confident blue. Clear enough for a board pack.',
   art:{framing:'People or products in a bright workplace, mid-shot, natural posture, with clean straight lines.',lighting:'Bright natural daylight, neutral white balance, soft shadows.',motifs:'Glass, pale wood, laptops seen from behind, hands at work, a single blue object.',avoid:'Staged handshakes, heavy colour grading, clutter, visible brand logos or screen text.'},
   layouts:['panel-left','compare','stat','list','headline','cta']},
  '# Clean Corporate\nWhite panels, navy type and one confident blue. Use it for product updates, process explainers and anything a cautious reader has to trust. Panels have straight edges. Images are bright, natural workplace photographs without staged poses. State what is known, mark what is not, and keep the comparison slide for real before-and-after differences.',
  [{heading:'The quarterly review, shortened',body:'One page your team will read.',spec:'Synthetic example',button:'See the format',visualPrompt:'A bright meeting table with one open laptop seen from behind and a blue notebook, daylight, subject on the right.',layout:'panel-left'},
   {heading:'Old review and new review',body:'Before\nForty slides\nRead by two people\n\nAfter\nOne page\nRead before the meeting',visualPrompt:'',layout:'compare'},
   {heading:'What we will report',body:'What was planned\nWhat happened\nWhat we will change',visualPrompt:'',layout:'list'}]),
 style('maple-field-organic','Field Organic',
  {background:'#EEF1E6',foreground:'#23301F',accent:'#3F6B3A',font:'serif',footer:'maplestudios.ai',panelShape:'curve',accentStyle:'benefit',surface:'rich'},
  {summary:'Sage paper, deep green serif type and morning light on natural materials.',
   art:{framing:'Natural objects or hands at work, close and unposed, with soft background falloff.',lighting:'Early morning light, long soft shadows, a slight green-gold warmth.',motifs:'Leaves, seedlings, linen, unglazed clay, weathered wood, undyed paper.',avoid:'Plastic, studio flash, saturated artificial colour, perfectly symmetrical arrangements.'},
   layouts:['panel-bottom','panel-corner','list','testimonial','headline','cta']},
  '# Field Organic\nSage panels, deep green serif type and a leaf-green accent. Use it for food, wellbeing, craft and sustainability stories. Images show natural materials in morning light, close and unposed. Write plainly and specifically: name the material, the season, the step. Never imply a health or environmental result that has no source.',
  [{heading:'Grown slowly',body:'What a longer season gives back.',button:'Read the notes',visualPrompt:'Seedlings in unglazed clay pots on weathered wood, early light with long soft shadows, subject in the upper half.',layout:'panel-bottom'},
   {heading:'What we look for at the market',body:'What is in season this week\nWho grew it and where\nHow it was stored on the way',visualPrompt:'',layout:'list'},
   {heading:'A kitchen that follows the weather',body:'Lead with the season, then the idea.',visualPrompt:'',layout:'headline'}]),
 style('maple-blueprint','Blueprint',
  {background:'#0B2545',foreground:'#EAF2FB',accent:'#7FD1FF',font:'sans',footer:'maplestudios.ai',panelShape:'straight',accentStyle:'benefit',headingCase:'upper',surface:'rich'},
  {summary:'Navy drafting paper, pale blue line work and capital headings, for how-it-works carousels.',
   art:{framing:'A technical line drawing or isometric cutaway of one system, centred, with clear empty margins.',lighting:'No lighting: flat line work in pale blue on deep navy with a faint grid.',motifs:'Isometric cutaways, dimension lines without numbers, exploded views, dashed connection paths.',avoid:'Photography, colour fills, realistic shading, any labels, numbers or annotation text.'},
   layouts:['band-top','list','compare','stat','headline','cta']},
  '# Blueprint\nDeep navy panels, pale blue line work and capital headings. Use it to explain how something works: architecture, pipelines, processes with parts. Images are technical drawings with no labels, because Maple sets every word itself. Number the steps, keep each to one line, and use the comparison slide for two designs side by side.',
  [{heading:'How the request travels',body:'Four stops between the click and the answer.',spec:'Synthetic example',visualPrompt:'An isometric cutaway line drawing of a simple pipeline with dashed connection paths, pale blue on navy, subject in the lower half.',layout:'band-top'},
   {heading:'The path, in order',body:'The request arrives\nIt is checked\nIt is routed\nThe answer returns',visualPrompt:'',layout:'list'},
   {heading:'Two ways to build it',body:'One queue\nSimple to run\nSlower at peak\n\nMany queues\nMore to watch\nSteady at peak',visualPrompt:'',layout:'compare'}]),
 style('maple-atelier-serif','Atelier Serif',
  {background:'#14110F',foreground:'#F3EDE2',accent:'#C9A45C',font:'serif',footer:'maplestudios.ai',panelShape:'straight',accentStyle:'benefit',surface:'rich'},
  {summary:'Warm black, ivory serif type and a brass accent. Quiet luxury with a lot of shadow.',
   art:{framing:'One object presented like a still life, low angle, with the rest of the frame falling into shadow.',lighting:'Low-key single source, long falloff, warm highlights on metal and stone.',motifs:'Marble, brass, dark velvet, cut glass, a single stem or ribbon.',avoid:'Bright backgrounds, crowded sets, colourful props, visible price tags or packaging text.'},
   layouts:['overlay-left','overlay-right','headline','testimonial','cta']},
  '# Atelier Serif\nWarm black panels, ivory serif type and a brass accent. Use it for premium products and considered announcements. Images are low-key still lifes: one object, one light, deep shadow. Write sparingly. A name, one line of benefit and one detail are enough; let the button stay outlined. Never claim rarity, awards or materials without a source.',
  [{heading:'The evening edition',body:'Made in small numbers.',spec:'Synthetic example · no product claims',button:'Enquire',visualPrompt:'A cut-glass bottle on dark marble with one warm light and deep shadow, brass detail, subject on the right.',layout:'overlay-left'},
   {heading:'Fewer things, chosen well',body:'Synthetic style example for a statement slide.',visualPrompt:'',layout:'headline'},
   {heading:'By appointment',body:'One conversation, then a proposal.',button:'Arrange a time',visualPrompt:'A brass key on dark velvet, low-key light, subject on the left.',layout:'overlay-right'}]),
 style('maple-studio-product','Studio Product',
  {background:'#F7F4EF',foreground:'#1B1B1F',accent:'#C2410C',font:'sans',footer:'maplestudios.ai',panelShape:'arch',accentStyle:'both',surface:'rich'},
  {summary:'A product hero on a coloured seamless backdrop with nothing but a large name, benefit, spec and button.',
   art:{framing:'One product as the hero, filling its side of the frame at a three-quarter angle, on a seamless backdrop.',lighting:'Large soft key light with a gentle gradient across the backdrop and a clean contact shadow.',motifs:'Seamless colour backdrops that echo the product, a plinth or simple block, one supporting prop at most.',avoid:'Lifestyle scenes, hands, several products at once, packaging text, logos, reflections of the studio.'},
   layouts:['panel-corner','panel-left','panel-right','overlay-left','headline','stat','compare','cta']},
  '# Studio Product\nWarm white panels with one sweeping edge, near-black type and a burnt-orange accent, beside a full-bleed product photograph. Every product slide follows one grammar and carries nothing else: the name set very large, one line of benefit in the accent colour, one spec line, one button. Keep the same backdrop family, light and angle across the deck so it reads as one set. Specs must come from the supplied sources.',
  [{heading:'Aurora desk lamp',body:'Warm light that follows your day.',spec:'Synthetic example · specs come from your sources',button:'See the range',visualPrompt:'A desk lamp at a three-quarter angle on a plinth, seamless amber backdrop with a soft gradient, subject on the right.',layout:'panel-left'},
   {heading:'Field kettle',body:'Boils fast, pours slowly.',spec:'Synthetic example',button:'Compare sizes',visualPrompt:'A matte kettle on a simple block, seamless teal backdrop, soft key light, subject in the lower right.',layout:'panel-corner'},
   {heading:'Which one suits you',body:'Compact\nFits a shelf\nOne setting\n\nFull size\nFills a desk\nThree settings',visualPrompt:'',layout:'compare'}]),
];
export const builtinStyles:StyleProfile[]=[mapleEditorial,...referenceStyles,...added];

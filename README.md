# Human brain in 3D

An interactive model of one real human brain. Turn it, cut it open, look at scanned tissue and find structures by name, all in the browser.

**Open it: https://siyuanchen2008.github.io/brain-model-3d/**

[![The brain with one corner taken off. Grey tissue shows on the cut faces, and the deep structures stand in the opening with their names.](img/pic-open.webp)](https://siyuanchen2008.github.io/brain-model-3d/)

## What it shows

- 415 structures as 3D models (left and right counted separately)
- 27 cortical areas on each side
- 386 tissue sections, one for every millimetre in three directions, at 0.04 mm per pixel
- Nine guided views and a short tour

The base is [BigBrain](https://doi.org/10.1126/science.1235381), one donated human brain that researchers in Jülich and Montreal cut into 7,404 sections, stained and scanned.

## Who made it

This is a student project. The idea and the decisions were mine. I wanted a detailed model, not a quick, light one, and I set the order of the work: finer scans first, then more structures, then better accuracy from published papers and open datasets.

I tried the first desktop version and rejected it. It was hard to control, it had too few structures, and the inside could not be seen. I asked for a direct way to look inside and choose a region, and the cutting tools and the list of structures come from that.

I built the model and this website by directing Claude, an AI made by Anthropic, which wrote the code and processed the data from my instructions. The structures it outlined itself are marked in the model and counted below. No anatomist has reviewed the model.

## Limits

This is a model for learning, not a medical tool. Of the 415 structures, 96 were mapped on this brain by researchers and 58 were outlined on it by AI. The other 261 are approximate: 150 come from average-brain atlases and 111 from another person.

- It is one brain, from a 65-year-old man. Other brains differ, and cutting and mounting the sections stretched and tore some tissue.
- The approximate parts show roughly where a structure lies, not its exact border in this brain. This holds for the thalamic nuclei, most brainstem nuclei, the fibre tracts, the venous sinuses and the arteries.
- Some borders are conventions, because the tissue shows no clear edge there. Examples are the top and bottom of the internal capsule and the flat edges of the hypothalamus.
- Some parts are incomplete: the lower part of the claustrum, the optic nerves and the front of the superior sagittal sinus. Only 27 areas of the cortex are named on each side.

## Run it on your own computer

It is a static website with no build step. It needs a local web server, because browsers do not load the data files from a plain folder:

```
python3 -m http.server
```

Then open http://localhost:8000. You need a current browser with WebGL 2.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `about.html`, `style.css` | The two pages |
| `js/` | Page code (`app.js`), 3D drawing (`scene.js`), names on the picture (`labels.js`), guided views (`views.js`), libraries (`vendor/`) |
| `data/model.json` | Names, sources and descriptions |
| `data/*.bin` | Compressed 3D models |
| `data/slices_*.bin`, `data/full_*.bin` | Tissue sections, small and full size, several to a file |
| `img/` | Pictures of the views |
| `DATA-ATTRIBUTION.md` | Sources, credits and licences |

## Licence

[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), because the main data sources use it. You may use and change this work for non-commercial purposes if you credit the sources and share your version under the same licence. The libraries and the typeface have their own licences, see `LICENSE.md`.

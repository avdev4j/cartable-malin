# three.js (r188)

`three-0.188.0.min.js` is the part of [three.js](https://threejs.org) that the 3D view of La Route uses
(`../course3d.js`). MIT License, see `three-LICENSE.txt`.

The app has no build step, so the file is committed. To rebuild it (for example after a three.js update):

```sh
mkdir /tmp/three && cd /tmp/three && npm init -y && npm i three@0.188.0 esbuild
# entry.js re-exports from "three" exactly the names that ../course3d.js imports
npx esbuild entry.js --bundle --minify --format=esm --legal-comments=none --outfile=three-0.188.0.min.js
```

The file is loaded only when a child opens La Route. If it can't be loaded, or if the device has no WebGL,
the game falls back to its 2D drawing.

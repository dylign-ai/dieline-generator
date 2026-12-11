# Dylign Dieline Generator

An open-source, parametric packaging dieline generator for CPG founders, packaging designers, graphic designers, developers, and AI agents. Choose a packaging structure, enter your dimensions, review the dieline and the 3D model, and download a full-size vector file. The standalone editor runs in your browser without an account.

[Try the hosted Dylign Dieline Generator](https://dylign.com/tools/dieline-generator).

## Run with Docker

With Docker and Compose installed, clone this repository and start the editor.

```sh
git clone https://github.com/dylign-ai/dieline-generator.git
cd dieline-generator
docker compose up -d --build
```

Open `http://localhost:8080`. Compose binds to the local machine by default. Set `DIELINE_PORT` to change the port or `DIELINE_BIND_ADDRESS` to use a different interface. `docker compose down` stops the application. The build fetches dependencies and base images. Once running, the editor, 3D preview, and downloads work without internet access.

## Templates

- **Pouches** — Stand up Pouch, Flat Bottom Pouch, Flat Pouch, and Stick Pack
- **Boxes** — Mailer Box and Folding Carton
- **Bags & Wrap** — Shopping Bag
- **Rollstock** — Rollstock Film for Flat Pouch, Stick Pack, and Pillow pouch

Use a standard size or enter your own dimensions. Switch between inches and millimetres without changing the physical size. The setup panel shows the structure and add-ons available for each product. You can use the dieline and export when the device cannot render WebGL.

## Download formats

- **PDF** includes a base dieline and an annotated page at the original physical scale. Print at 100% using your viewer's actual-size setting.
- **Illustrator compatible (.ai)** contains the same vector PDF under an `.ai` extension. Open it in Adobe Illustrator and choose the page that you want to edit.

Confirm dimensions, stock and production tolerances with your packaging supplier before production.

## Develop locally

```sh
npm ci
npm run dev
npm test
npm run build
```

Use Node.js 24. Template defaults and checks are in `src/core/config.ts`. The canvas and PDF exporter use `src/core/drawing.ts`. The Three.js preview uses the same validated dimensions and the existing parametric packaging models.

### Example specification

Choose **Flat Pouch**, switch to millimetres and **Custom size**, and enter 120 mm wide by 180 mm high with the standard 6 mm seal. The equivalent TypeScript configuration uses the same functions as the editor.

```ts
import { createDielineConfig, validateDielineConfig } from './src/core/config';

const config = createDielineConfig('flat-pouch', 'mm');
config.sizeMode = 'custom';
config.dimensionsMm = { width: 120, height: 180 };
config.structuralOptions.sealWidthMm = 6;
const error = validateDielineConfig(config);
```

See [contributing](CONTRIBUTING.md) to propose a change or report a geometry issue.

## Roadmap

- Add SVG export and a versioned JSON specification.
- Evaluate DXF export, industry presets, and integrations for npm, CLI, and MCP.

## Custom packaging

On Dylign, use a 3D preview, get an instant quote, request printed samples, and place custom packaging orders. [Explore custom packaging with Dylign](https://dylign.com/).

## License

Dylign-owned source is licensed under MIT. See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).

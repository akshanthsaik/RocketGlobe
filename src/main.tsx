// src/main.tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
// Archivo is self-hosted and declared in theme.css (public/fonts/*.woff2),
// so there is no font package import here.
// Cesium's widgets.css is not imported here: vite-plugin-cesium injects a
// <link> to /cesium/Widgets/widgets.css into index.html, so importing it as
// well shipped the same stylesheet twice in a production build.
import "./styles/theme.css";
import "./styles/globals.css";
import "./styles/animations.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

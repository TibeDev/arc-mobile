import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import App from "./App";
import "./remote/RemoteApp/RemoteApp.css";
import "./styles/controls.css";
import "./styles/pluginExtensions.css";
import "./App.css";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Missing #root element.");
createRoot(rootElement).render(<App />);

import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import App from "./App";
import "./remote/RemoteApp.css";
import "./styles/controls.css";
import "./styles/pluginExtensions.css";
import "./App.css";

createRoot(document.getElementById("root")!).render(<App />);

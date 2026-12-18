import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { MainWindow } from "./components/main/MainWindow";
import { QuickAddWindow } from "./components/quick-add/QuickAddWindow";
import { ToastWindow } from "./components/toast/ToastWindow";

function getWindowLabel(): string {
  try {
    return getCurrentWebviewWindow().label;
  } catch {
    return "main";
  }
}

export default function App() {
  const label = getWindowLabel();
  if (label === "quick-add") {
    return <QuickAddWindow />;
  }
  if (label === "toast") {
    return <ToastWindow />;
  }
  return <MainWindow />;
}

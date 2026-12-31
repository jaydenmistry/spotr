import { render } from "@testing-library/react";
import { renderToString } from "react-dom/server";

/** Draws the page like the server does, lets the visitor get to it first, then starts React. */
export function renderAfterEarlyInput(page: React.ReactElement, fillIn: (container: HTMLElement) => void) {
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(page);
  fillIn(container);
  return render(page, { container, hydrate: true });
}

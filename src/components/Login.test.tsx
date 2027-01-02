import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { listen } from "@tauri-apps/api/event";
import { tvModeAtom, tvSignInReturnAtom } from "../atoms/tv";
import { loadLanguage } from "../i18n";
import { copySoneLogin, hasSoneInstall } from "../api/tidal";
import { isAuthenticatedAtom } from "../atoms/auth";
import Login from "./Login";

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({
    startPkceAuth: vi.fn(),
    completePkceAuth: vi.fn(),
    startDeviceAuth: vi.fn(),
    pollDeviceAuth: vi.fn(),
    importSession: vi.fn(),
    getUserPlaylists: vi.fn(),
  }),
}));
vi.mock("../api/tidal", () => ({
  getSavedCredentials: vi.fn(async () => ({ clientId: "", clientSecret: "" })),
  getDefaultCredentials: vi.fn(async () => ({
    clientId: "c",
    clientSecret: "s",
  })),
  hasPkceDefaults: vi.fn(async () => true),
  parseTokenData: vi.fn(),
  hasSoneInstall: vi.fn(async () => false),
  copySoneLogin: vi.fn(),
  startPkceLoginWindow: vi.fn(),
  startPkceBrowserLogin: vi.fn(),
  completePkceBrowserLogin: vi.fn(),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async () => () => {}),
}));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

const renderLogin = (fromTv: boolean) => {
  const store = createStore();
  store.set(tvSignInReturnAtom, fromTv);
  const r = render(
    <Provider store={store}>
      <Login />
    </Provider>,
  );
  return { ...r, store };
};

it.each([
  [
    { kind: "User", message: { code: "auth.codeMissing", detail: null } },
    "Die Weiterleitung von TIDAL enthielt keinen Autorisierungscode",
  ],
  [{ kind: "Api", message: { status: 400, body: "bad code" } }, "bad code"],
  [{ kind: "Parse", message: "bad reply" }, "bad reply"],
  ["API error (400): x", "API error (400): x"],
])("shows why the sign-in window failed", async (payload, text) => {
  await loadLanguage("de");
  onTestFinished(async () => void (await loadLanguage("en")));
  renderLogin(false);
  const [, failed] = vi
    .mocked(listen)
    .mock.calls.filter(([name]) => name === "pkce-login-error")
    .pop()!;
  act(() => failed({ event: "pkce-login-error", id: 1, payload }));
  expect(await screen.findByText(text)).toBeTruthy();
});

it("offers no way back to TV sign-in unless it came from there", async () => {
  renderLogin(false);
  await screen.findByText("Sign in with TIDAL");
  expect(
    screen.queryByRole("button", { name: /back to tv sign-in/i }),
  ).toBeNull();
});

it("goes back to TV sign-in when it came from there", async () => {
  const { store } = renderLogin(true);
  const back = await screen.findByRole("button", {
    name: /back to tv sign-in/i,
  });
  // A remote's OK can take it straight back.
  expect(document.activeElement).toBe(back);
  fireEvent.click(back);
  expect(store.get(tvModeAtom)).toBe(true);
  expect(store.get(tvSignInReturnAtom)).toBe(false);
});

it("forgets the way back once it closes (signed in here)", async () => {
  const { store, unmount } = renderLogin(true);
  await screen.findByRole("button", { name: /back to tv sign-in/i });
  unmount();
  expect(store.get(tvSignInReturnAtom)).toBe(false);
});

it("keeps the way back out of storage, so a restart drops it", () => {
  const store = createStore();
  store.set(tvSignInReturnAtom, true);
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
  expect(createStore().get(tvSignInReturnAtom)).toBe(false);
});

it("offers SONE's login only when SONE is installed", async () => {
  renderLogin(false);
  await screen.findByText("Sign in with TIDAL");
  expect(screen.queryByText("Use my SONE login")).toBeNull();
});

it("signs in with SONE's login, and says why when it can't", async () => {
  vi.mocked(hasSoneInstall).mockResolvedValueOnce(true);
  vi.mocked(copySoneLogin)
    .mockRejectedValueOnce({
      kind: "User",
      message: { code: "auth.soneLogin", detail: null },
    })
    .mockResolvedValueOnce({
      access_token: "a",
      refresh_token: "r",
      expires_in: 1,
      token_type: "Bearer",
      user_id: 1,
    });
  const { store } = renderLogin(false);
  fireEvent.click(await screen.findByText("Use my SONE login"));
  expect(await screen.findByText(/No signed-in SONE was found/)).toBeTruthy();
  expect(store.get(isAuthenticatedAtom)).toBe(false);

  await act(async () => fireEvent.click(screen.getByText("Use my SONE login")));
  expect(store.get(isAuthenticatedAtom)).toBe(true);
});

it("warns that a login code is limited to AAC", async () => {
  renderLogin(false);
  fireEvent.click(await screen.findByText("Login Code"));
  expect(screen.getByText(/Plays in AAC at up to 320/)).toBeTruthy();
});

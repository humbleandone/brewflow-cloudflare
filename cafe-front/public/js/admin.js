// Admin: display settings (KV) and menu photos (R2 bytes + D1 key).
import { getMenu, getSettings, saveSettings, uploadPhoto, photoURL, listOrders, staffToken, ApiError } from "./api.js";
import { h, $, money, toast } from "./dom.js";

const MAX_BYTES = 2 * 1024 * 1024;

async function login(event) {
  event?.preventDefault();
  if (event) staffToken.set($("#login").token.value.trim());
  try {
    await listOrders("active"); // cheapest staff-only call: proves the token
  } catch (error) {
    staffToken.clear();
    return showLogin(error instanceof ApiError && error.status === 401 ? "Токен буруу байна" : error.message);
  }
  $("#login").hidden = true;
  $("#panel").hidden = false;
  await Promise.all([loadSettings(), loadPhotos()]);
}

function showLogin(message) {
  $("#panel").hidden = true;
  $("#login").hidden = false;
  $("#login-error").hidden = !message;
  $("#login-error").textContent = message ?? "";
}

async function loadSettings() {
  const s = await getSettings();
  const form = $("#settings");
  for (const name of ["cafeName", "tagline", "hours", "announcement"]) form[name].value = s[name];
  form.accepting.checked = s.accepting;
}

async function submitSettings(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $("button[type=submit]", form);
  button.disabled = true;
  try {
    await saveSettings({
      cafeName: form.cafeName.value, tagline: form.tagline.value, hours: form.hours.value,
      announcement: form.announcement.value, accepting: form.accepting.checked,
    });
    $("#settings-result").textContent = `✓ KV-д хадгаллаа (${new Date().toLocaleTimeString("mn-MN", { hour12: false })})`;
    $("#settings-result").dataset.kind = "ok";
  } catch (error) {
    $("#settings-result").textContent = error.message;
    $("#settings-result").dataset.kind = "warn";
  } finally {
    button.disabled = false;
  }
}

async function loadPhotos() {
  const menu = await getMenu();
  $("#photos").replaceChildren(...menu.map(photoRow));
}

function photoRow(item) {
  const input = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", "aria-label": `${item.name} зураг` });
  const info = h("p", { class: "muted small key" }, item.imageKey ? `R2: ${item.imageKey}` : "Зураггүй (placeholder)");
  const img = h("img", { src: photoURL(item), alt: item.name, width: 96, height: 72 });
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.size > MAX_BYTES) return toast("Зураг 2 MB-аас том байна", "warn");
    info.textContent = "Хуулж байна…";
    try {
      const result = await uploadPhoto(item.id, file);
      img.src = photoURL({ ...item, imageKey: result.key });
      info.textContent = `R2: ${result.key} · ${(result.size / 1024).toFixed(0)} KB · ${result.contentType}`;
      toast(`${item.name}: зураг R2-д хадгалагдлаа`, "ok");
    } catch (error) {
      info.textContent = error.message;
      toast(error.message, "warn");
    }
    input.value = "";
  });
  return h("div", { class: "photo-row", dataset: { id: item.id } },
    img,
    h("div", { class: "grow" }, h("strong", {}, `${item.id}. ${item.name}`), h("span", { class: "muted" }, ` · ${money(item.price)}`), info),
    h("label", { class: "ghost button file" }, "Зураг сонгох", input));
}

$("#login").addEventListener("submit", login);
$("#settings").addEventListener("submit", submitSettings);
if (staffToken.get()) login(); else showLogin();

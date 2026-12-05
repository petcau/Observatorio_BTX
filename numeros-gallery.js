(() => {
  "use strict";

  const title = document.querySelector("[data-gallery-title]");
  const description = document.querySelector("[data-gallery-description]");
  const image = document.querySelector("[data-gallery-image]");
  const buttons = [...document.querySelectorAll("[data-infographic-src]")];
  const lightbox = document.querySelector("[data-infographic-lightbox]");
  const lightboxImage = document.querySelector("[data-infographic-lightbox-image]");
  const lightboxClose = document.querySelector("[data-infographic-lightbox-close]");
  let returnFocus = null;

  if (!image || !buttons.length) return;
  if (lightbox && lightbox.parentElement !== document.body) document.body.append(lightbox);

  function openLightbox() {
    if (!lightbox || !lightboxImage || !lightboxClose) return;

    returnFocus = document.activeElement;
    lightboxImage.src = image.currentSrc || image.src;
    lightboxImage.alt = image.alt;
    lightbox.hidden = false;
    document.body.classList.add("infographic-lightbox-open");
    lightboxClose.focus();
  }

  function closeLightbox() {
    if (!lightbox || lightbox.hidden) return;

    lightbox.hidden = true;
    document.body.classList.remove("infographic-lightbox-open");
    if (returnFocus instanceof HTMLElement) returnFocus.focus();
  }

  function activate(button) {
    const nextSource = button.dataset.infographicSrc;
    if (!nextSource || image.getAttribute("src") === nextSource) return;

    buttons.forEach((item) => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      if (active) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    });

    if (title) title.textContent = button.dataset.infographicTitle || "Ciência em números";
    if (description) description.textContent = button.dataset.infographicDescription || "";
    image.classList.add("is-switching");
    image.src = nextSource;
    image.alt = button.dataset.infographicAlt || "";
  }

  image.addEventListener("load", () => {
    image.classList.remove("is-switching");
  });

  image.tabIndex = 0;
  image.setAttribute("role", "button");
  image.setAttribute("aria-label", "Expandir infográfico para tela inteira");
  image.addEventListener("click", openLightbox);
  image.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openLightbox();
  });

  lightboxClose?.addEventListener("click", closeLightbox);
  lightbox?.addEventListener("click", (event) => {
    if (event.target === lightbox) closeLightbox();
  });
  lightbox?.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || !lightboxClose) return;
    event.preventDefault();
    lightboxClose.focus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeLightbox();
  });

  buttons.forEach((button) => {
    button.addEventListener("click", () => activate(button));
  });
})();

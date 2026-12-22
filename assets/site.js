// Page behaviour outside the hero animation: contact links, booking planner, menu and scroll effects.
// CONTACT is defined in index.html.
(() => {
  const wa = (text) => `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(text)}`;
  const booking = ({ service = "", car = "", problem = "", place = "", when = "", name = "" } = {}) => [
    service ? `Hello Remote Garage, I'd like to book: ${service}.` : "Hello Remote Garage, I'd like to book a mechanic.",
    "",
    ...(service ? [] : ["Service needed: "]),
    `Car make & model: ${car}`,
    `What's wrong: ${problem}`,
    `Location: ${place}`,
    `Preferred date & time: ${when}`,
    `Name: ${name}`,
  ].join("\n");

  document.querySelectorAll("[data-wa], [data-wa-text]").forEach((a) => {
    a.href = "waText" in a.dataset ? wa(a.dataset.waText) : wa(booking({ service: a.dataset.wa }));
    if (a.matches(".service a")) {
      a.setAttribute("aria-label", a.textContent.trim() + " · " + a.dataset.wa + " on WhatsApp");
    }
    a.target = "_blank";
    a.rel = "noopener";
  });
  document.querySelectorAll("[data-tel]").forEach((a) => (a.href = `tel:${CONTACT.phone}`));
  document.querySelectorAll("[data-email]").forEach((a) => (a.href = `mailto:${CONTACT.email}`));
  document.querySelectorAll("[data-phone-text]").forEach((s) => (s.textContent = CONTACT.phoneText));
  document.querySelectorAll("[data-email-text]").forEach((s) => (s.textContent = CONTACT.email));
  document.getElementById("year").textContent = new Date().getFullYear();

  // Open / closed, from the posted hours (daily 7am - 7pm, East Africa time)
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Nairobi" }).format(new Date()));
  const open = hour >= 7 && hour < 19;
  document.querySelectorAll("[data-status]").forEach((s) => {
    s.textContent = open ? "Open now" : "Opens 7am";
    s.classList.add("status");
    s.classList.toggle("closed", !open);
    s.hidden = false;
  });

  // Booking planner: the message is written as the form is filled in.
  const form = document.getElementById("planner");
  const preview = document.getElementById("preview");
  const send = document.getElementById("send");
  const suggest = document.getElementById("suggest");
  const locate = document.getElementById("locate");
  let pin = "";
  function compose() {
    const picked = [...form.querySelectorAll("[name=symptom]:checked")];
    const service = [...new Set(picked.map((i) => i.dataset.service))].join(", ");
    const when = form.when.value
      ? new Date(form.when.value).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
      : "";
    const message = booking({
      service,
      car: form.car.value.trim(),
      problem: picked.map((i) => i.value).join(", "),
      place: [form.place.value.trim(), pin].filter(Boolean).join(" "),
      when,
      name: form.who.value.trim(),
    });
    preview.textContent = message;
    send.href = wa(message);
    suggest.textContent = service ? "Sounds like: " : "Pick all that apply.";
    if (service) suggest.append(Object.assign(document.createElement("b"), { textContent: service }));
  }
  const pop = () => {
    preview.classList.remove("pop");
    void preview.offsetWidth;          // restart the animation
    preview.classList.add("pop");
  };
  form.addEventListener("input", compose);
  form.addEventListener("change", () => { compose(); pop(); });
  locate.addEventListener("click", () => {
    if (pin) {
      pin = "";
      locate.textContent = "Add my current location";
      compose();
      return;
    }
    if (!navigator.geolocation) { locate.textContent = "Location isn't available here"; return; }
    locate.textContent = "Finding you…";
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        pin = `https://maps.google.com/?q=${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`;
        locate.textContent = "Remove my location";
        compose();
        pop();
      },
      () => { locate.textContent = "Couldn't get it: type the place above"; },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  });
  compose();

  // Cursor light on the service cards
  document.querySelectorAll(".service").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  });

  // Mobile menu
  const nav = document.querySelector(".nav");
  const menuButton = nav.querySelector(".menu-btn");
  const setMenu = (isOpen) => {
    nav.classList.toggle("menu-open", isOpen);
    menuButton.setAttribute("aria-expanded", isOpen);
  };
  menuButton.addEventListener("click", () => setMenu(!nav.classList.contains("menu-open")));
  nav.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("menu-open")) {
      setMenu(false);
      menuButton.focus();
    }
  });

  document.addEventListener("click", e => {
    if (!nav.contains(e.target)) setMenu(false);
  });
  nav.addEventListener("focusout", e => {
    if (e.relatedTarget && !nav.contains(e.relatedTarget)) setMenu(false);
  });

  // Scroll: progress bar, current section, and the van driving through the steps
  const bar = nav.querySelector(".progress");
  const links = [...nav.querySelectorAll(".nav-links a")];
  const road = document.querySelector(".road");
  const steps = [...document.querySelectorAll(".step")];
  const floating = document.querySelector(".wa-float");
  const scrolly = document.getElementById("scrolly");
  const contact = document.getElementById("contact");
  function onScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
    for (const a of links) {
      const r = document.querySelector(a.hash).getBoundingClientRect();
      a.classList.toggle("current", r.top < innerHeight * 0.4 && r.bottom > innerHeight * 0.4);
    }
    const drive = Math.min(1, Math.max(0, (innerHeight * 0.85 - road.getBoundingClientRect().top) / (innerHeight * 0.6)));
    road.style.setProperty("--drive", drive);
    road.style.setProperty("--turn", `${drive * (road.clientWidth / 102) * 300}deg`);
    steps.forEach((s, i) => s.classList.toggle("lit", drive > 0.02 + i * 0.4));
    // keep the floating button out of the way where the page already offers WhatsApp
    const c = contact.getBoundingClientRect();
    const overHero = scrolly.getBoundingClientRect().bottom > innerHeight * 0.75;
    nav.classList.toggle("solid", scrollY > 24);
    floating.classList.toggle("away", overHero || c.top < innerHeight * 0.9);
  }
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll);
  onScroll();

  if (!("IntersectionObserver" in window)) {
    document.documentElement.classList.remove("js");
    return;
  }
  // Reveal blocks as they come into view, staggered within a row
  const revealer = new IntersectionObserver((entries) => {
    let n = 0;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.style.setProperty("--delay", `${Math.min(n++, 4) * 0.06}s`);
      e.target.classList.add("in");
      revealer.unobserve(e.target);
    }
  }, { rootMargin: "0px 0px -8% 0px" });
  document.querySelectorAll("section.content > :not(.services, .steps, .split, .road, .booking), .service, .step, .split > *, .booking > *")
    .forEach((el) => { el.classList.add("reveal"); revealer.observe(el); });
})();

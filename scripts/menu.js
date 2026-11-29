// Mobile menu: the hamburger button shows and hides the navigation list.
const menuButton = document.querySelector(".navbar-toggler");
const navigation = document.querySelector("#site-navigation");

// One function changes the menu and keeps the button label and aria-expanded in sync.
const setMenu = (open) => {
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
  navigation.classList.toggle("show", open);
};

menuButton.addEventListener("click", () => {
  setMenu(menuButton.getAttribute("aria-expanded") !== "true");
});

// Choosing a link closes the menu.
navigation.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    setMenu(false);
  }
});

// Pressing Escape closes the menu and returns focus to the button.
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
    setMenu(false);
    menuButton.focus();
  }
});

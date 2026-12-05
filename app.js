(function () {
  "use strict";

  var year = document.getElementById("year");
  var map = document.querySelector(".hero-map");

  if (year) {
    year.textContent = String(new Date().getFullYear());
  }

  if (!map || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }

  map.addEventListener("pointermove", function (event) {
    var bounds = map.getBoundingClientRect();
    var x = (event.clientX - bounds.left) / bounds.width - 0.5;
    var y = (event.clientY - bounds.top) / bounds.height - 0.5;
    map.style.setProperty("--mx", String(x * 5) + "px");
    map.style.setProperty("--my", String(y * 5) + "px");
  });

  map.addEventListener("pointerleave", function () {
    map.style.setProperty("--mx", "0px");
    map.style.setProperty("--my", "0px");
  });
})();


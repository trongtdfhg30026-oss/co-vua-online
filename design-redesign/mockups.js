/* JS tối thiểu cho mẫu tĩnh: theme, tab Nước đi/Chat, sao chép link,
   lật bàn, âm thanh, đóng/mở bảng kết quả, tấm chat mobile. */
(function () {
  var root = document.documentElement;

  /* --- Theme tối/sáng --- */
  var saved = null;
  try { saved = window.localStorage.getItem("mock-theme"); } catch (e) {}
  if (saved === "light" || saved === "dark") root.setAttribute("data-theme", saved);
  var themeBtns = document.querySelectorAll("[data-theme-toggle]");
  themeBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      root.setAttribute("data-theme", next);
      try { window.localStorage.setItem("mock-theme", next); } catch (e) {}
      btn.setAttribute("aria-label", next === "light" ? "Chuyển sang giao diện tối" : "Chuyển sang giao diện sáng");
    });
  });

  /* --- Tab Nước đi / Chat --- */
  document.querySelectorAll("[data-tabs]").forEach(function (group) {
    var btns = group.querySelectorAll("[data-tab]");
    btns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var target = document.getElementById(btn.getAttribute("data-tab"));
        if (!target) return;
        btns.forEach(function (b) { b.setAttribute("aria-selected", b === btn ? "true" : "false"); });
        var scope = group.closest(".panel") || document;
        scope.querySelectorAll(".tab-panel").forEach(function (p) { p.hidden = (p !== target); });
      });
    });
  });

  /* --- Sao chép link --- */
  document.querySelectorAll("[data-copy]").forEach(function (btn) {
    var input = document.getElementById(btn.getAttribute("data-copy"));
    var label = btn.querySelector(".copy-label");
    var original = label ? label.textContent : "";
    var timer = null;
    btn.addEventListener("click", function () {
      if (!input) return;
      var done = function () {
        btn.classList.add("copied");
        btn.setAttribute("aria-live", "polite");
        if (label) label.textContent = "Đã sao chép";
        clearTimeout(timer);
        timer = setTimeout(function () {
          btn.classList.remove("copied");
          if (label) label.textContent = original;
        }, 2000);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(input.value).then(done, function () {
          input.select();
          document.execCommand("copy");
          done();
        });
      } else {
        input.select();
        document.execCommand("copy");
        done();
      }
    });
  });

  /* --- Âm thanh: bật/tắt --- */
  document.querySelectorAll("[data-sound]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var on = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.querySelector(".icon-on").hidden = !on;
      btn.querySelector(".icon-off").hidden = on;
      btn.setAttribute("aria-label", on ? "Âm thanh: đang bật" : "Âm thanh: đã tắt");
    });
  });

  /* --- Lật bàn --- */
  document.querySelectorAll("[data-flip]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var board = document.querySelector(btn.getAttribute("data-flip"));
      if (board) board.classList.toggle("flipped");
    });
  });

  /* --- Đề nghị hòa: đổi trạng thái đã gửi --- */
  document.querySelectorAll("[data-draw]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var sent = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", sent ? "true" : "false");
      var lab = btn.querySelector(".action-label");
      if (lab) lab.textContent = sent ? "Đã gửi hòa" : "Hòa";
    });
  });

  /* --- Bảng kết quả: đóng / hiện lại --- */
  var resultPanel = document.getElementById("result-panel");
  var restoreBar = document.getElementById("restore-result");
  document.querySelectorAll("[data-close-result]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (resultPanel) resultPanel.hidden = true;
      if (restoreBar) restoreBar.classList.add("show");
    });
  });
  var restoreBtn = document.getElementById("restore-result-btn");
  if (restoreBtn) restoreBtn.addEventListener("click", function () {
    if (resultPanel) resultPanel.hidden = false;
    if (restoreBar) restoreBar.classList.remove("show");
  });

  /* --- Tấm chat mobile --- */
  document.querySelectorAll("[data-open-chat]").forEach(function (btn) {
    btn.addEventListener("click", function () { document.body.classList.add("chat-open"); });
  });
  document.querySelectorAll("[data-close-chat]").forEach(function (btn) {
    btn.addEventListener("click", function () { document.body.classList.remove("chat-open"); });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") document.body.classList.remove("chat-open");
  });

  /* --- Trạng thái bàn đấu qua ?state=: promotion / draw-offer / offline / abort / resign --- */
  var params = new URLSearchParams(window.location.search);
  var state = params.get("state");
  if (state === "promotion" || state === "draw-offer" || state === "offline" || state === "abort" || state === "resign") {
    document.body.setAttribute("data-state", state);
  }
  document.querySelectorAll("[data-resign]").forEach(function (btn) {
    btn.addEventListener("click", function () { document.body.setAttribute("data-state", "resign"); });
  });
  document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
    btn.addEventListener("click", function () { document.body.removeAttribute("data-state"); });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") document.body.removeAttribute("data-state");
  });

  /* --- Dải nước đi ngang mobile: tự cuộn tới nước mới nhất --- */
  var moves = document.querySelector(".moves");
  if (moves) moves.scrollLeft = moves.scrollWidth;
})();

// 움직임 설정 — 저장한 선택이 없으면 기기의 「동작 줄이기」 설정을 따른다. (0xathena 페이지와 같은 방식)
// html[data-motion="on" | "off"] 하나로 인장 회전·스캔선·부엉이 비행을 함께 켜고 끈다.
(function () {
  var KEY = 'ss_studio_motion_off';
  var root = document.documentElement;
  var system = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var pref = null;
  try { pref = localStorage.getItem(KEY); } catch (e) {}
  function reduced() { return pref === null ? !!(system && system.matches) : pref === '1'; }
  function render() {
    var off = reduced();
    root.setAttribute('data-motion', off ? 'off' : 'on');
    var b = document.getElementById('motionToggle');
    if (b) { b.setAttribute('aria-pressed', String(off)); b.textContent = off ? '움직임 켜기' : '움직임 줄이기'; }
  }
  render();                                  // 화면을 그리기 전에 먼저 정한다(깜빡임 방지)
  document.addEventListener('DOMContentLoaded', function () {
    render();
    var b = document.getElementById('motionToggle');
    if (b) b.addEventListener('click', function () {
      pref = reduced() ? '0' : '1';
      try { localStorage.setItem(KEY, pref); } catch (e) {}
      render();
    });
  });
  if (system && system.addEventListener) system.addEventListener('change', render);
})();

/* 全局快捷键 */
(function (HB) {
  'use strict';
  var U = HB.utils;
  var S = HB.shortcuts = {};

  function inField(t) {
    if (!t) return false;
    var tag = (t.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
  }

  S.init = function () {
    window.addEventListener('keydown', function (e) {
      var ctrl = e.ctrlKey || e.metaKey;
      if (e.code === 'Space' && !inField(e.target)) {
        e.preventDefault();
        HB.canvas.setSpace(true);
        return;
      }
      if (inField(e.target)) return;

      if (ctrl) {
        var k = e.key.toLowerCase();
        if (k === 'z' && e.shiftKey) { e.preventDefault(); HB.redo(); return; }
        if (k === 'z') { e.preventDefault(); HB.undo(); return; }
        if (k === 'y') { e.preventDefault(); HB.redo(); return; }
        if (k === 'd') {
          e.preventDefault();
          var cur = HB.getSelected();
          if (cur) {
            var copy = U.deepClone(cur);
            copy.id = U.uid('el');
            copy.name = cur.name + ' 副本';
            copy.x += 24; copy.y += 24;
            HB.addElement(copy);
          }
          return;
        }
        if (k === '0') { e.preventDefault(); HB.zoom.fit(); return; }
        if (k === '1') { e.preventDefault(); HB.zoom.reset100(); return; }
        if (k === '=' || k === '+') { e.preventDefault(); HB.zoom.step(1); return; }
        if (k === '-') { e.preventDefault(); HB.zoom.step(-1); return; }
        return;
      }

      var el = HB.getSelected();
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (el && !el.locked) { e.preventDefault(); HB.removeElement(el.id); }
        return;
      }
      if (e.key === 'Escape') {
        HB.select(null);
        if (HB.panels && HB.panels.isVisible()) HB.panels.hide();
        return;
      }
      if (e.key === 'r' || e.key === 'R') { HB.rulers.setRulers(!HB.state.ui.showRulers); return; }
      if (e.key === 'g' || e.key === 'G') { HB.rulers.setGuides(!HB.state.ui.showGuides); return; }

      var arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[e.key] && el && !el.locked) {
        e.preventDefault();
        var step = e.shiftKey ? 10 : 1;
        el.x = U.round(el.x + arrows[e.key][0] * step, 1);
        el.y = U.round(el.y + arrows[e.key][1] * step, 1);
        HB.canvas.syncElement(el);
        HB.canvas.renderSelection();
        HB.commit();
      }
    });

    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space') HB.canvas.setSpace(false);
    });
    window.addEventListener('blur', function () { HB.canvas.setSpace(false); });
  };
})(window.HB);

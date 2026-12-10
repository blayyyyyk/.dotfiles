-- Paneru Lua configuration (hot-reloaded on save).
--
-- Hook into window-manager events:
--   paneru.on("window_focused", function(e) paneru.log("focused " .. e.window_id) end)
--
-- Bind keys to commands (chord syntax matches [bindings]):
--   paneru.bind("alt - b", "window balance")
--
-- ...or to a function. Handlers are given the whole layout as a value they can
-- transform; nothing moves until you return one, so computing a layout and
-- discarding it costs nothing. See CONFIGURATION.md.
--   paneru.bind("alt - j", function(ws)
--     return ws:focus(ws:east(ws:focused()))
--   end)

paneru.setup {
  swipe = {
    deceleration = 1.0,
    gesture = {
      fingers_count = 3,
    },
  },
}


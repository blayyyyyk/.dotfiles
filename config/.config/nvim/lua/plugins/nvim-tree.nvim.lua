return {
  "nvim-tree/nvim-tree.lua",
  version = "*",
  lazy = false,
  dependencies = {
    "nvim-tree/nvim-web-devicons",
  },
    config = function()
        vim.api.nvim_set_hl(0, 'NvimTreeNormal', { link = 'NormalNC' })
        
        require("nvim-tree").setup({
            renderer = {
                indent_markers = {
                    enable = true,
                    icons = {
                        corner = "└ ",
                        edge = "│ ",
                        item = "│ "
                    }
                }
            }
        })
  end,
}
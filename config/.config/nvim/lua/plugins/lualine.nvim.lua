local function get_color(group, attr)
    local hl = vim.api.nvim_get_hl(0, { name = group, link = false })
    local color = hl[attr]
    if not color then return nil end
    return string.format('#%06x', color)
end

return {
    "nvim-lualine/lualine.nvim",
    dependencies = { 'nvim-tree/nvim-web-devicons' },
    config = function ()
        -- Eviline config for lualine
        -- Author: shadmansaleh
        -- Credit: glepnir
        local lualine = require('lualine')
        local gruvbox_material = require('lualine.themes.gruvbox-material')
        gruvbox_material.normal.c.bg = get_color('NormalNC', 'bg')
        -- Color table for highlights
        -- stylua: ignore
        local colors = {
          bg       = get_color('NormalNC', 'bg') or '#202328',
          fg       = get_color('NormalNC', 'fg') or '#bbc2cf',
          yellow   = '#ECBE7B',
          cyan     = '#008080',
          darkblue = '#081633',
          green    = '#98be65',
          orange   = '#FF8800',
          violet   = '#a9a1e1',
          magenta  = '#c678dd',
          blue     = '#51afef',
          red      = get_color('ErrorMsg', 'fg'),
        }
        
        local conditions = {
          buffer_not_empty = function()
            return vim.fn.empty(vim.fn.expand('%:t')) ~= 1
          end,
          hide_in_width = function()
            return vim.fn.winwidth(0) > 80
          end,
          check_git_workspace = function()
            local filepath = vim.fn.expand('%:p:h')
            local gitdir = vim.fn.finddir('.git', filepath .. ';')
            return gitdir and #gitdir > 0 and #gitdir < #filepath
          end,
        }
        
        -- Config
        local config = {
          options = {
            -- Disable sections and component separators
            -- Is it me or the symbol for modified us really weird
            component_separators = { left = '', right = ''},
            section_separators = { left = '', right = ''},
            theme = gruvbox_material,
          },
          sections = {
              lualine_a = {'mode'},
              lualine_b = {'branch', 'diff', 'diagnostics'},
              lualine_c = {'filename'},
              lualine_x = {'encoding', 'fileformat', 'filetype'},
              lualine_y = {'progress'},
              lualine_z = {'location'}
            },
            inactive_sections = {
              lualine_a = {},
              lualine_b = {},
              lualine_c = {'filename'},
              lualine_x = {'location'},
              lualine_y = {},
              lualine_z = {}
            },
        }
        
        
        
        -- Now don't forget to initialize lualine
        lualine.setup(config)
    end
}
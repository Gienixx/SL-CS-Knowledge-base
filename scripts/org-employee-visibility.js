import { supabase } from './supabaseClient.js'
import { refreshEmployeeDisplay } from './employee-display-refresh.js'

export function initializeOrgEmployeeVisibility(profileDetails) {
  const chart = document.querySelector('[data-workforce-org-chart]')
  if (!chart) return
  const manager = chart.querySelector('[data-org-manager]')
  const cards = [...chart.querySelectorAll('[data-org-manager] .org-card, .team-grid li')]
  const entries = cards.map(card => {
    const modalId = card.dataset.modalTarget
    const label = profileDetails[modalId]?.name ?? card.querySelector('h3')?.textContent ?? card.textContent
    return { card, modalId, label: label.trim() }
  })

  const refresh = refreshEmployeeDisplay(async () => {
    let visible = new Set()
    try {
      const { data, error } = await supabase.rpc('workforce_visible_org_cards', {
        p_labels: entries.map(entry => entry.label)
      })
      if (error) throw error
      visible = new Set(data.map(row => row.label))
    } catch (error) {
      console.error('Unable to load employee visibility:', error.message)
    }
    for (const { card, modalId, label } of entries) {
      card.hidden = !visible.has(label)
      if (card.hidden && modalId) {
        const modal = document.getElementById(modalId)
        if (modal) modal.style.display = 'none'
      }
    }
    manager.hidden = !manager.querySelector('.org-card:not([hidden])')
    chart.querySelector('[data-org-manager-connector]').hidden = manager.hidden
    chart.querySelector('.team-grid').hidden = false
    for (const box of chart.querySelectorAll('.team-box')) {
      box.hidden = !box.querySelector('li:not([hidden])')
    }
  })
  return refresh()
}

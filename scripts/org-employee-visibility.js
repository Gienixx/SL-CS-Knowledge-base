import { supabase } from './supabaseClient.js'
import { refreshEmployeeDisplay } from './employee-display-refresh.js'

const chart = document.querySelector('[data-workforce-org-chart]')

if (chart) {
  const manager = chart.querySelector('[data-org-manager]')
  const connector = chart.querySelector('[data-org-manager-connector]')
  const teamGrid = chart.querySelector('.team-grid')
  const teams = [...teamGrid.querySelectorAll('.team-box')]
  const cards = [...chart.querySelectorAll('[data-org-card]')]
  const feedback = chart.querySelector('[data-org-visibility-error]')
  const retry = feedback.querySelector('button')

  function render(visible) {
    for (const card of cards) {
      card.hidden = !visible.has(card.dataset.orgCard)
      if (card.hidden && card.dataset.modalTarget) {
        const modal = document.getElementById(card.dataset.modalTarget)
        if (modal) modal.style.display = 'none'
      }
    }
    manager.hidden = !manager.querySelector('[data-org-card]:not([hidden])')
    connector.hidden = manager.hidden
    for (const team of teams) {
      team.hidden = !team.querySelector('[data-org-card]:not([hidden])')
    }
    teamGrid.hidden = teams.every(team => team.hidden)
  }

  const refresh = refreshEmployeeDisplay(async () => {
    retry.disabled = true
    // Revalidate before displaying employee entries from a restored tab.
    manager.hidden = connector.hidden = teamGrid.hidden = true
    try {
      const { data, error } = await supabase.rpc('workforce_visible_org_cards')
      if (error) throw error
      render(new Set(data.map(row => row.card_key)))
      feedback.hidden = true
    } catch (error) {
      render(new Set())
      feedback.hidden = false
      console.error('Unable to load employee visibility:', error.message)
    } finally {
      retry.disabled = false
    }
  })
  retry.addEventListener('click', refresh)
  refresh()
}

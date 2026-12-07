// Family Hub Meals card (2026.12.2.1): the meal plan on its own, like a Skylight Meals page.
// It IS the calendar card (family-week-calendar-card.js), locked to its Meals view with meals_only - so it shares
// everything the calendar's Menu already has: the meal grid and menu editor, Edit mode drag and drop, leftovers,
// weekly repeats, sides, who's cooking, Recipe Box, Suggestions, Templates, the Grocy shopping list, the + button
// (Meal Suggestion, Meal Block, Recipe), permissions, themes, E-ink and Accessibility. Only the calendar parts
// (other views, people filter, Right now, calendar entries and reminders) are hidden.
(function () {
  function define() {
    if (customElements.get("family-hub-meals-card")) return;
    const Base = customElements.get("family-week-calendar-card");
    class FamilyHubMealsCard extends Base {
      static getStubConfig() {
        return { title: "Meals" };
      }
      static getConfigForm() {
        return {
          schema: [
            { name: "title", selector: { text: {} } },
            { name: "hide_fab", selector: { boolean: {} } },
            { name: "fab_position", selector: { select: { options: [{ value: "dashboard", label: "Bottom corner of the dashboard" }, { value: "card", label: "Inside this card" }] } } },
          ],
          computeLabel: (s) => ({ title: "Title", hide_fab: "Hide the + button", fab_position: "Where the + button goes" })[s.name],
        };
      }
      setConfig(config) {
        super.setConfig(Object.assign({ title: "Meals" }, config || {}, { meals_only: true }));
      }
    }
    // the calendar's own full editor is for the calendar; this card uses the simple form above
    FamilyHubMealsCard.getConfigElement = undefined;
    customElements.define("family-hub-meals-card", FamilyHubMealsCard);
  }
  if (customElements.get("family-week-calendar-card")) define();
  else customElements.whenDefined("family-week-calendar-card").then(define);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === "family-hub-meals-card")) {
    window.customCards.push({
      type: "family-hub-meals-card",
      name: "Family Hub Meals",
      description: "The meal plan on its own: the calendar's Meals view with its menu editor, drag and drop, Recipe Box and + button.",
      preview: false,
    });
  }
})();

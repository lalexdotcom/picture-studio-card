import type { HomeAssistant } from "./types";

/**
 * Home Assistant has no way for a custom card to register a translation catalog:
 * `localize` only serves the frontend's own keys, `loadBackendTranslation` needs an
 * integration behind it, and `loadFragmentTranslation` is reserved for HA's panels.
 * So anything HA has no key for ships here. Everything HA does have a key for goes
 * through `hass.localize` instead — see form-schemas and badge-list.
 */
const STRINGS = {
  en: {
    items: "Items",
    stacking_hint: "The first items in the list are drawn on top.",
    anchor: "Position",
    anchor_anchored: "Anchored",
    anchor_auto: "Automatic",
    ratio: "Ratio",
    size_and_position: "Size and position",
    size_mode: "Size",
    size_mode_adaptive: "Adaptive",
    size_mode_fixed: "Fixed",
    size_value: "Value",
    visibility: "Visibility",
    chrome_enabled: "Draw a chrome",
    chrome_radius: "Radius",
    chrome_opacity: "Opacity",
    chrome_content_ratio: "Content",
    halo_enabled: "Stand out",
    halo_enabled_helper:
      "Adds a shadow and a light rim so the element stays readable on any picture.",
    chrome_pill: "Pill",
    chrome_padding: "Padding",
    label_empty: "Empty",
    label_empty_hint: "This item shows nothing",
    visibility_visible: "Visible",
    visibility_hidden: "Hidden",
    visibility_invalid: "Invalid conditions",
    derived_from: "Based on",
    unknown_item: "Unreadable item",
    unknown_item_type: "Unknown item type",
    unknown_config_missing: "Missing config",
    unknown_element_type: "Unknown element type",
    unknown_badge_type: "Unknown badge type",
    unsupported_badge_type: "Unsupported badge type",
    badge_type_unavailable: "This badge type is not available on this Home Assistant.",
    visibility_unreadable: "Unreadable conditions",
    visibility_unreadable_body:
      "This item's conditions are not a list. They are ignored, and the item always shows.",
    visibility_reset: "Reset",
    section_background: "Background",
    section_image: "Image",
    section_filters: "Filters",
    section_entity: "Entity",
    width: "Width",
    height: "Height",
    keep_ratio: "Keep the image's proportions",
    keep_ratio_forced: "Forced: a live camera keeps its own proportions.",
    live_camera_ratio:
      "A live camera keeps its own proportions. The height stays saved and applies again when the view is Auto.",
    keep_ratio_helper:
      "The height follows the picture. Clear it to set both dimensions and stretch the image.",
    picture_entity: "Image or camera entity",
    items_error: "Some items are unreadable",
    items_warning: "Some items need attention",
    aspect_ratio_hint: "16:9, 16x9, 1.78 or 56.25% — decimals use a point.",
    keep_ratio_restore: "Restore the image's proportions",
    element_hotspot: "Clickable area",
    hotspot_no_interaction: "No valid interaction",
  },
  fr: {
    items: "Items",
    stacking_hint: "Les premiers items de la liste sont au-dessus.",
    anchor: "Position",
    anchor_anchored: "Ancré",
    anchor_auto: "Automatique",
    ratio: "Ratio",
    size_and_position: "Taille et position",
    size_mode: "Taille",
    size_mode_adaptive: "Adaptative",
    size_mode_fixed: "Fixe",
    size_value: "Valeur",
    visibility: "Visibilité",
    chrome_enabled: "Dessiner un habillage",
    chrome_radius: "Rayon",
    chrome_opacity: "Opacité",
    chrome_content_ratio: "Contenu",
    halo_enabled: "Détacher",
    halo_enabled_helper:
      "Ajoute une ombre et un liseré clair pour rester lisible sur n'importe quelle image.",
    chrome_pill: "Pilule",
    chrome_padding: "Marge",
    label_empty: "Vide",
    label_empty_hint: "Cet item n'affiche rien",
    visibility_visible: "Visible",
    visibility_hidden: "Caché",
    visibility_invalid: "Conditions invalides",
    derived_from: "D'après",
    unknown_item: "Item illisible",
    unknown_item_type: "Type d'item inconnu",
    unknown_config_missing: "Config manquante",
    unknown_element_type: "Type d'élément inconnu",
    unknown_badge_type: "Type de badge inconnu",
    unsupported_badge_type: "Type de badge non pris en charge",
    badge_type_unavailable: "Ce type de badge n'est pas disponible sur ce Home Assistant.",
    visibility_unreadable: "Conditions illisibles",
    visibility_unreadable_body:
      "Les conditions de cet item ne forment pas une liste. Elles sont ignorées, et l'item reste toujours visible.",
    visibility_reset: "Réinitialiser",
    section_background: "Fond",
    section_image: "Image",
    section_filters: "Filtres",
    section_entity: "Entité",
    width: "Largeur",
    height: "Hauteur",
    keep_ratio: "Conserver les proportions de l'image",
    keep_ratio_forced: "Imposé : une caméra en direct conserve ses proportions.",
    live_camera_ratio:
      "Une caméra en direct conserve ses propres proportions. La hauteur reste enregistrée et s'applique à nouveau en vue Auto.",
    keep_ratio_helper:
      "La hauteur suit l'image. Décochez pour fixer les deux dimensions et étirer l'image.",
    picture_entity: "Entité image ou caméra",
    items_error: "Des items sont illisibles",
    items_warning: "Des items demandent attention",
    aspect_ratio_hint: "16:9, 16x9, 1.78 ou 56.25% — les décimales s'écrivent avec un point.",
    keep_ratio_restore: "Rétablir les proportions de l'image",
    element_hotspot: "Zone cliquable",
    hotspot_no_interaction: "Aucune interaction valide",
  },
} as const;

export type StringKey = keyof (typeof STRINGS)["en"];

/** The user's stored preference wins; `language` is HA's already-resolved fallback. */
const languageOf = (hass?: HomeAssistant): string =>
  (hass?.locale?.language ?? hass?.language ?? "en").toLowerCase();

/**
 * `fr-CA` and the like fall back to the base language, then to English — the same
 * degradation HA applies, so a missing translation is never a missing string.
 */
export const localizeOwn = (hass: HomeAssistant | undefined, key: StringKey): string => {
  const language = languageOf(hass);
  const table: Partial<Record<StringKey, string>> =
    STRINGS[language as keyof typeof STRINGS] ??
    STRINGS[language.split("-")[0] as keyof typeof STRINGS] ??
    STRINGS.en;
  return table[key] ?? STRINGS.en[key];
};

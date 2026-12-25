# Human-OS Interface Showcase

This guide describes the current mobile interface and the visual direction being refined. Screenshots are point-in-time product captures and may show development data; never publish screenshots containing real personal details, credentials, or private conversations.

## Nova chat

The chat screen is the primary companion surface.

Current interface elements visible in the app include:
- Nova identity and presence indicator.
- Settings and voice-call entry points.
- Conversation bubbles and message timestamps.
- Quick-action chips for common workflows.
- Image attachment, microphone, text input, and generation stop controls.

The visual refinement in this branch focuses on clearer header hierarchy, a more tactile Nova identity, a contained composer surface, and larger touch targets. It does not change chat transport, model selection, recording behavior, or message semantics.

## Neural Galaxy

The Neural Galaxy is the exploratory interface for connected memory.

The current screen includes:
- A 2D / 3D view switch.
- Department filters and connection filters.
- A node-and-edge canvas with domain-specific colors.
- Node and connection inspection.
- Pinch-to-zoom and drag/pan gestures.
- On-screen zoom-in, zoom-out, and reset controls.
- A compact hint that explains the core gestures.

The Galaxy already supports pinch gestures and explicit zoom controls. The refinement improves their discoverability and accessibility labels; it does not change the underlying graph layout algorithm or claim a measured retrieval-speed improvement.

## Visual language

- **Base:** deep charcoal / midnight canvas for the graph and companion surfaces.
- **Primary accent:** violet for Nova identity and primary actions.
- **Memory domains:** distinct colors for family, work, goals, lifestyle, and identity.
- **Connections:** solid domain relationships and visually distinct cross-domain bridges.
- **Motion:** subtle transitions and responsive gestures; avoid motion that obscures labels or makes the graph hard to inspect.

## Product behavior and boundaries

The UI may show a presence state, but that indicator must reflect the actual service/app state. It must not imply uninterrupted background execution when Android or iOS has suspended the app.

Camera, microphone, and other protected device capabilities must remain permission-based and user-visible. The app's ability to display a control does not mean that an integration is enabled or authorized.

See [Agency, Permissions, and Safety Boundaries](AGENCY_AND_SAFETY.md) for the safety model.

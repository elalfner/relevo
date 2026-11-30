## ADDED Requirements

### Requirement: The documentation says to run one command per conversation
The guide and the commands page SHALL each hold the paragraph below, word for word, in English, and the commands page SHALL have it next to the comparison between `go` in a session and `--local`: "**One conversation per command.** Every turn of a conversation sends again everything said before it, so the longer a conversation is, the more tokens each step costs. Run each Relevo command in a new conversation: the issue, its branch and its comments hold what the next command needs. The one step that depends on the conversation is `think` followed by `issue`: save the agreement when `think` offers it, then run `/relevo:issue <path>`."

The Spanish pages SHALL each hold this one, word for word, in the same place: "**Una conversación por comando.** Cada turno de una conversación vuelve a enviar todo lo dicho antes, así que cuanto más larga es, más tokens cuesta cada paso. Ejecuta cada comando de Relevo en una conversación nueva: el issue, su rama y sus comentarios guardan lo que necesita el siguiente. El único paso que depende de la conversación es `think` seguido de `issue`: guarda el acuerdo cuando `think` lo ofrezca y luego ejecuta `/relevo:issue <ruta>`."

#### Scenario: English pages
- **WHEN** a person reads the guide or the commands page in English
- **THEN** each holds the English paragraph, and the commands page has it next to the comparison

#### Scenario: Spanish pages
- **WHEN** a person reads the same two pages in Spanish
- **THEN** each holds the Spanish paragraph in the same place

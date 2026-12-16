# Mediator pitch deck

Open `output/Mediator_Pitch_Deck.pptx` in PowerPoint. The 10-slide deck uses the supplied logo, real local-demo captures, editable text and diagrams, a native settlement-rules table, and speaker notes with sources.

The deck describes the working local prototype. Sepolia and wallet connection remain planned. The pilot approach and possible transaction fee are explicitly proposed, with no claimed customers, revenue, fundraising amount, or market size.

The source builder uses the installed PowerPoint application and plain PowerShell. No new dependencies are required. The dedicated slide runtime was unavailable in this session, so native PowerPoint creates, saves, reopens, and renders the presentation instead.

To regenerate from the repository root on this Windows computer:

```powershell
./pitch-deck/build.ps1
```

Keep the existing assets in `frontend/public/mediator-logo.jpeg` and `showcase/work.local/shots/`. The builder creates a private draft and slide PNGs in `work.local/`, checks text geometry and notes, reopens the saved presentation, and copies the completed deck into `output/`. It closes only the presentation it creates. Both generated directories are ignored by Git.

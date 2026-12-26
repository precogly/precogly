# Guest Editor

The guest editor provides a local, account-free threat-modeling workflow at
[`/guest`](http://localhost:5173/guest). You can define context, draw a DFD, record
threats and controls, and save the model as CycloneDX 2.0 TM-BOM JSON, the same
shape the signed-in workspace exports and imports.

!!! warning "Save your work"
    Guest models are not stored in Precogly's database. Use **Save** or **Save As**
    before closing the tab or navigating away.

## Start a guest model

Open `/guest` on your Precogly installation. Click the model title to rename it, then use
**Add / Edit Context** to record:

- Session facilitator, participants, and meeting date
- System description and business criticality
- Data assets, classifications, and CIA ratings
- Assumptions and their validity (unverified, verified, invalid, unknown)
- Explicit out-of-scope items

This context is included in the saved CycloneDX file and the guest Word report.

![Guest Editor system context dialog](../assets/images/guest-editor-context.png)

## Draw the data flow diagram

Use the toolbar to add processes, data stores, human and system actors, zones, and
system-scope containers. Connect nodes with flows and draw boundaries between zones. Edit
each item in the side panel: zones have a type and an optional trust level, flows have a
type and an authentication list, and boundaries have a type and crossing requirements,
with the same Advanced sections as the signed-in editor.

The notation selector switches between **DFD3** and **Yourdon** shapes. The model's
notation is retained when you save and reopen the CycloneDX file.

See [DFD Editor](../concepts/dfd-editor.md) for the shared canvas concepts and keyboard
shortcuts. Features that depend on an organization, library packs, or backend records are
available only in the signed-in workspace.

## Add threats and controls

Click **Analyze Threats** to open the three-column view:

1. Select a component, system scope, flow, zone or boundary.
2. Add a threat with a name, description, severity, optional STRIDE category and triage. A threat can have several targets, or cover the whole system. **Edit targets** changes the list.
3. Give a rationale when you accept, delegate or eliminate a threat.
4. Add controls and choose their functions. One control can be linked to several threats.

Threats and controls have numbers (`T3`, `C2`). They are stored in the file and never reused.

## Save and reopen files

Guest files use the `.cdx.json` extension and hold a CycloneDX 2.0 Threat Modeling BOM. A file keeps its serial number across saves. Its version goes up when the content changes.

Files saved by Precogly 0.5 or earlier, by the guest editor or by the server, are converted when you open them. A notice says so. **Save** writes the current format. See [Upgrading to v0.6.0](../getting-started/upgrading.md).

The guest editor edits the first blueprint of a file. When a file has more blueprints, a
notice says so ("This file has N more blueprints. They are not shown here and are kept
when you save."), and a threat that also targets something in a hidden blueprint keeps
that target. Everything else the guest editor does not show (risks,
business objectives, review details, attack trees) is kept and written back unchanged.
Anything in a file that could not be read as it was is listed on screen when the file
opens.

- **Save** writes to the currently opened file when the browser supports the File System
  Access API. The first save prompts for a location.
- **Save As** always prompts for a new filename.
- **Open** loads a previously saved guest CycloneDX file.
- **Cmd/Ctrl+S** performs the same action as **Save**.

Browsers without the File System Access API download a new `.cdx.json` file on save and
use a file picker when opening a model. Keep the most recent download as the current copy.

## Export and report

The diagram toolbar exports the canvas as PNG or SVG. From **Analyze Threats**, click **Report** to download a Word document with the system context, diagram, threats and controls.

## Guest and signed-in work

Guest mode suits workshops and trying things out. Use the signed-in workspace for library packs, people and access, versions, evidence and risks.

To move a file into the workspace, open a portfolio item, go to **Threat Models** and click **Import TM-BOM**.

For interchange details, see [Importing and Exporting](importing-exporting.md).

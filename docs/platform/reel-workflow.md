# Reel storyboard and template export

Each Reel content item has a separate saved storyboard for each existing delivery channel. The Design step can create scenes from the channel's saved script, or start with a blank scene. The deterministic script splitter does not call a model. Review the narration, set short on-screen copy, add visual direction, and adjust durations before saving.

The first version supports 1–20 scenes, 0.5–30 seconds each, up to 180 seconds total. Each scene stores text and timing only. Visual direction is a production note; it is not interpreted as code or converted into generated footage. Saving uses the current item revision and current project/item permissions, rejects publication locks and archived projects/items, reopens review when necessary, and preserves publication history. The ten previous storyboard versions are retained; restore reads the saved server version and creates a new revision. A source-change notice appears when the channel script differs from the script used for the saved storyboard.

Exports use the saved storyboard and require content download permission:

- Production JSON includes exact cumulative scene times, copy, visual direction, caption cues and limitations. It contains no revision history or actor IDs.
- SRT contains one approximate cue per narrated scene, using the edited duration. It is not forced alignment; check it against recorded narration.
- Silent template MP4 is a local browser recording of the fixed Maple text-card canvas at 1080×1920. The same drawing code powers the preview. Every scene needs on-screen text. It includes no speech, music, external media or generated footage. Recording is available only when the browser reports MP4 encoding support; otherwise the UI offers the production package and SRT. A successful capability check does not guarantee that every device can encode the requested resolution.

MP4 export runs in real time, takes the reel's duration, and is bounded to 180 seconds, 100 MiB and a duration-plus-15-second timeout. It stops on cancellation, tab hiding, encoder failure or unmount and releases media tracks, animation frames and event listeners. The browser download is not automatically uploaded, approved, scheduled or published. Review the result and upload the final MP4 through the existing channel asset flow.

No new dependencies, server render queue, GPU service, ComfyUI instance, paid generation call or executable model output is involved. A future server fallback would need a single bounded worker, private temporary files, fixed FFmpeg arguments with no shell interpolation or remote inputs, resource/timeout limits, cleanup, and item revision/permission checks before attaching a completed asset. That fallback is not implemented here.

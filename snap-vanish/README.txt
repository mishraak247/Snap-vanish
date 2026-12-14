SNAP VANISH    /    1.0    /    Desktop Chrome

INSTALL
1. Extract the whole ZIP. Keep the extracted folder in a permanent location.
2. Visit chrome://extensions in Chrome and turn on Developer mode.
3. Click Load unpacked and select the folder containing manifest.json.
4. Open Chrome's Extensions menu and pin Snap Vanish.

TRY IT IN PRIVATE
Click the extension and choose Practice room. Start camera & mic and allow
access. Click Capture room. Move completely out of view for four seconds,
then wait for "Room saved" before sitting down. The camera must stay still.
Try Snap now, then Bring me back. Stop the practice camera before joining
a call. The practice room and calls share effect settings, not room photos.

USE IN A MEETING
1. Open the meeting site in Chrome. Before joining, turn on Snap Vanish in
   the popup. Grant access only to a site you trust. Reload that tab once,
   then let the meeting site open its camera and mic in the pre-join preview.
   If you joined already, leave and rejoin after enabling the extension.
2. Turn off the site's blur, virtual backgrounds and related effects. Check
   that the popup recognizes your camera and mic. Capture room in the popup.
   Stay out of frame until it says the room was saved. Keep lighting steady.
   Re-capture if the site reopens your camera or your camera moves.
3. Hold your hand near your face, palm facing the camera. Briefly touch
   thumb and middle fingertip, keep your index finger separate, and make
   an audible snap, curling your middle finger quickly toward your palm.
   Wait for the effect to finish before snapping again.
4. Snap now or Alt+Shift+V also toggles the effect in your active tab.
   If Chrome hasn't assigned it, use chrome://extensions/shortcuts.
5. Turn off the switch to restore live camera and audio on that site.
   Reload after turning off to fully remove the processing adapter. You can
   revoke the site's permission in Chrome's extension details.

CUSTOMIZE
Choose You for live video, Ember the fox, Pixel the robot or Nova the alien.
Characters replace your body with an animated character that follows your
face, tilt, blinks and mouth. Halo, Shades and Orbit also work on live video.
Use Reset for defaults. Settings are shared between enabled calls. Direction
refers to outgoing video. Mirrored self-views can show the opposite direction.

TROUBLESHOOTING AND LIMITS
- If the camera stays idle, enable on the final call hostname, then reload
  before joining. Check that the site sees a camera and microphone. Keep the
  tab visible. Use a recent Chrome with WebGL and graphics acceleration.
- For missed snaps, raise sensitivity, use even lighting and reduce the
  meeting app's mic noise suppression if possible. Lower sensitivity for
  false triggers. A matching visual gesture and a sharp audio onset are both
  required. A nearby unrelated click can coincide with a similar gesture.
- Use Capture room for the most accurate result. Without that, a local AI
  person mask identifies room samples. A small neural network estimates
  lighting from those samples and a patch algorithm fills unseen regions.
  Furniture or patterns can be wrong, and small parts of a person can remain.
  An unobstructed capture avoids those guesses. The vanished scene is still.
- Intended for compatible web calls, including Meet, Teams, Zoom and WhatsApp
  Web where browser calling is offered. Native/mobile apps cannot use this.
  Some websites cache the original browser API, use other origins or frames,
  reopen the camera after joining, or use a separate audio pipeline. If the
  effect does not work on a site, switch off and reload. Test first with
  another participant. This is an effect, not a privacy or security control.

CAMERA, MIC AND DATA
The extension processes the camera and microphone the site has permission
to use. Its local practice room separately asks for permission. All models,
fonts and effects are packaged here. No uploads, telemetry or cloud inference.
Only settings and site choices persist in extension storage. Camera images,
room samples and audio processing stay in memory. No recordings are saved.
The meeting service itself still transmits the call to other participants.

Snap Vanish silences its processed outgoing audio track when vanishing and
removes that silence when returning. It does not toggle the meeting's mute
icon or override the site's own mute. The mic and camera must keep sensing
locally to recognize the next snap, even while vanished. If the app disables
the output but keeps the underlying devices open, local tracking can continue.
To ensure privacy use the meeting's controls or a hardware mute. Closing the
call tab stops the extension there. Switching effects off while vanished
restores live video and outgoing sound, subject to the app's own controls.

# Requirements: Dead Air

## R1 Transmit a message
User story: As a volunteer, I want to broadcast a message by sound so phones nearby receive it without internet.
1. WHEN the user presses Transmit THE SYSTEM SHALL play the modem handshake sound, then the encoded data tones.
2. WHILE transmitting THE SYSTEM SHALL show which part is playing (for example "part 2 of 3") and disable the Transmit button.
3. IF the message is longer than one frame THE SYSTEM SHALL split it into numbered frames and send them in order.

## R2 Receive a message
User story: As a survivor, I want my phone to listen for messages and show them clearly.
1. WHEN the user turns on Listening THE SYSTEM SHALL ask for microphone permission and start decoding audio.
2. WHEN every frame of a message has arrived THE SYSTEM SHALL rebuild the message and show it as a card.
3. IF a frame arrives twice THE SYSTEM SHALL keep only one copy.
4. IF frames are missing after 30 seconds THE SYSTEM SHALL show which parts are missing and ask the sender to repeat.
5. IF the browser rejects microphone access with NotAllowedError (permission denied) THEN THE SYSTEM SHALL show help text explaining how to enable the microphone for this site in the browser settings and the operating system settings.
6. IF the browser rejects microphone access with NotFoundError THEN THE SYSTEM SHALL show help text asking the user to check that a microphone is connected and enabled.
7. IF the browser rejects microphone access with NotReadableError THEN THE SYSTEM SHALL show help text stating that another app may be using the microphone or the microphone has a hardware error, and asking the user to close other apps that use the microphone and retry.
8. IF the browser has no getUserMedia support or the page is in an insecure context THEN THE SYSTEM SHALL show help text asking the user to use a supported browser over HTTPS.
9. IF microphone access fails with any error other than those in criteria 5 to 8 THEN THE SYSTEM SHALL show a generic message that microphone access failed, together with the browser error message.
10. THE SYSTEM SHALL show help text for exactly one failure case per failed attempt, and SHALL NOT report NotFoundError, NotReadableError, unsupported-browser or unknown errors as permission denial.

## R3 Card types
1. THE SYSTEM SHALL support Medical, Location and Notice cards.
2. WHEN the Location card form is shown THE SYSTEM SHALL request a fresh GPS fix from the device and fill latitude and longitude from that fix, every time the form is shown, including when draft coordinates are already saved.
3. THE SYSTEM SHALL validate every received card and reject cards that fail the checksum.
4. WHEN the user presses Transmit on a Location card AND the current GPS fix is older than 2 minutes (or there is no current fix), THE SYSTEM SHALL request a fresh GPS fix with a 10-second timeout and broadcast the coordinates from that fix if it succeeds. WHEN the current fix is 2 minutes old or newer, THE SYSTEM SHALL broadcast it without requesting a new fix. IF the fresh fix fails or times out THEN THE SYSTEM SHALL fall back to the confirmation flow in R3.8 (or disable broadcasting per R3.9). THE SYSTEM SHALL NOT delay broadcasting by more than 10 seconds waiting for GPS.
5. WHILE the Location card form is shown THE SYSTEM SHALL display the age of the current fix in seconds (for example "fix 12 s ago") and update the displayed age as time passes.
6. THE SYSTEM SHALL treat coordinates restored from saved drafts as not current, and SHALL NOT display an age for them as if they were a GPS fix until a fresh fix is obtained.
7. IF a fresh GPS fix cannot be obtained (permission denied, timeout, or no GPS available) THEN THE SYSTEM SHALL tell the user the reason and SHALL let the user type latitude and longitude manually.
8. IF a fresh GPS fix cannot be obtained AND the Location card holds manually typed or older coordinates, THEN THE SYSTEM SHALL display the failure and the age of those coordinates (or "manual" when typed by the user) and SHALL allow broadcasting only after the user confirms broadcasting those coordinates.
9. IF a fresh GPS fix cannot be obtained AND the Location card holds no coordinates, THEN THE SYSTEM SHALL disable broadcasting.
10. THE SYSTEM SHALL NOT replace latitude or longitude the user typed with GPS coordinates unless the user asks for a fix (GET GPS FIX), and SHALL discard a GPS fix that arrives after the user edited the coordinates. WHEN the user presses Transmit on a Location card holding typed coordinates, THE SYSTEM SHALL skip the fresh fix of R3.4 and go straight to the confirmation in R3.8. This takes precedence over R3.2 and R3.4: typed coordinates may name another place, and replacing them would broadcast the user's own position instead.

## R4 Offline
1. WHEN the app has been opened once THE SYSTEM SHALL load and work fully with no network connection.
2. THE SYSTEM SHALL save received cards on the device so they survive a reload.

## R5 Accessibility
1. THE SYSTEM SHALL keep every action reachable with one large button (at least 56 px tall).
2. THE SYSTEM SHALL keep text contrast at WCAG AA or better in the spooky theme.

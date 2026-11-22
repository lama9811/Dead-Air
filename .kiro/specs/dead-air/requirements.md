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
5. IF microphone permission is denied THE SYSTEM SHALL explain how to turn it on.

## R3 Card types
1. THE SYSTEM SHALL support Medical, Location and Notice cards.
2. WHEN the user creates a Location card THE SYSTEM SHALL fill latitude and longitude from the device GPS.
3. THE SYSTEM SHALL validate every received card and reject cards that fail the checksum.

## R4 Offline
1. WHEN the app has been opened once THE SYSTEM SHALL load and work fully with no network connection.
2. THE SYSTEM SHALL save received cards on the device so they survive a reload.

## R5 Accessibility
1. THE SYSTEM SHALL keep every action reachable with one large button (at least 56 px tall).
2. THE SYSTEM SHALL keep text contrast at WCAG AA or better in the spooky theme.

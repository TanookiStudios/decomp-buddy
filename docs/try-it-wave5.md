# Wave 5: things to try on your own devices

One device at a time. Each list says what to open, what you should see, and what it looks like when it went wrong.
If something goes wrong, take a photo of the screen with your phone and send it over. That's all I need.

Before any of this: the new version has to be on that device. I'll tell you when a test build is ready and how to put
it on each one. None of this is released to the public.

---

## Steam Deck

### 1. Missing Linux parts (Install Doctor)
Why it's you: only a real Steam Deck has SteamOS's locked system.
1. Switch to Desktop Mode (hold the power button, pick **Switch to Desktop**).
2. Open Decomp Buddy, go to **Installed Games**, press **More…** on any game, then **Manage…**.
3. Scroll to **Install Doctor** and press **Check Now**.

What you should see: a list of ticks. If a game is missing a Linux part, a line says so, and because it's a Steam Deck
it says plainly that SteamOS doesn't let you add system parts (no command to copy).
Went wrong if: the Check button spins forever, or it shows a command starting with `sudo` on the Deck.

### 2. Play Without Internet
1. Same **Manage…** screen. Find **Play Without Internet** and tick it.
2. Press **Play** on that game. It should start normally.
3. If the game has anything online (an update check, online play), it should now say it can't connect.
4. Untick it and play again: online things work again.

Went wrong if: the game won't start at all with the box ticked (tell me which game), or ticking it shows an error.

### 3. Copy To SD Card (needs a Switch / 3DS / PSP game set up in Console Games, and an SD card)
1. Put the console's SD card in the Deck (the slot on the bottom edge).
2. In **Installed Games**, press **More…** on the console game, then **Copy To SD Card**.
3. Your card should be in the list with its free space. Press **Copy Here**.

What you should see: "Done: copied to ..." with a folder like `switch/Game Name`. Put the card back in the console and
the game should be in its homebrew menu.
Went wrong if: the card isn't in the list after **Look Again**, or the console can't find the game.

### 4. The controller file browser
1. Switch back to Gaming Mode and open Decomp Buddy from your Steam library (it opens in Big Picture Mode).
2. Exit Big Picture Mode with Start, go to **Settings**, and press **Change** next to the game folder, using only
   the controller.

What you should see: Decomp Buddy's own file browser, not the desktop one. D-pad moves, A opens a folder, B cancels,
and **Choose This Folder** picks it.
Went wrong if: a desktop-style window appears that the controller can't move in, or nothing appears at all.

### 5. The Decky plugin (last, and only if you have Decky Loader installed)
Why it's you: it only runs inside the Deck's Gaming Mode.
1. Copy `Decomp Buddy.zip` (I'll put it in Deliverables) onto the Deck, for example into Downloads.
2. In Gaming Mode press the **...** button, open the Decky tab (the plug icon), press the gear, turn on
   **Developer Mode**, then in **Developer** pick **Install Plugin From ZIP** and choose the file.
3. Open the **...** menu again: **Decomp Buddy** is in the Decky list.

What you should see: your installed games, each with **Play**, and a **Get Games** list with a search box.
- Press **Play** on a game: it starts, and it now shows in your Steam library as a shortcut.
- Press **Install** on a game that doesn't need your own file: progress lines, then "Installed. Press Play."
- A game that needs your own game file says **Finish In Decomp Buddy**: pressing it opens Decomp Buddy in Big
  Picture Mode.

Went wrong if: the panel says "Decomp Buddy didn't answer" (open the app once in Desktop Mode and try again; if it
still says that, send me a photo), Play does nothing, or Install never finishes.

---

## ROG Ally or Legion Go (Windows)

### 6. ROG Ally And Legion Go Mode
Why it's you: it reads the handheld's own model name, which only the real device has.
1. Install the test build. If Decomp Buddy was on it before, first rename its settings so it's a first run: tell me
   and I'll walk you through that one step.
2. Open Decomp Buddy.

What you should see: it opens straight into Big Picture Mode, with everything a bit bigger (125%). In **Settings**,
under **Start In Big Picture Mode**, a line says "This computer is a ROG Ally..." (or Legion Go).
Went wrong if: it opens as a normal window at normal size.
To turn it off: untick **Start In Big Picture Mode**.

### 7. The controller file browser on Windows
Same as step 4 above, on the handheld: with the controller, open Settings and change the game folder.

---

## Windows PC

### 8. Play Without Internet (the Windows way)
1. **Installed Games** → **More…** → **Manage…** → tick **Play Without Internet**.
2. Windows asks "Do you want to allow this app to make changes?" Press **Yes**. That's expected: it adds a firewall
   rule for this one game.
3. Play the game: anything online inside it should fail to connect. Untick it (Windows asks again, press **Yes**).

Went wrong if: Windows never asks and the box stays ticked, or the game still goes online with it ticked.
If you press **No** by accident: it says Windows didn't add the rule, and the box un-ticks itself. That's correct.

### 9. Copy To SD Card on Windows
Same as step 3, with the card in the PC's card reader (or a USB adapter).

---

## Linux PC

### 10. Missing Linux parts (with a command to copy)
1. Open Decomp Buddy, **Installed Games** → **More…** → **Manage…** → **Check Now** on a game that won't start.

What you should see if parts are missing: a line naming them, and a box with a command like
`sudo apt install libsdl2-2.0-0` with a **Copy** button. Press Copy, open a terminal, paste, press Enter, type your
password. Then press **Play** again.
Went wrong if: the command it shows fails with "Unable to locate package" (send me the exact line), or nothing is
listed even though the game says "error while loading shared libraries".

### 11. Play Without Internet on Linux
Same as step 2. If the box says "Not available here", send me that sentence: it tells me what your Linux is missing.

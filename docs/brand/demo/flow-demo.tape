# Relevo, from idea to merge in three scenes (you think, agents deliver, you decide): the scripted demo for the README.
#
# This is a simulated session. flow-demo.sh prints a made-up /relevo:think, /relevo:go,
# /relevo:review and /relevo:ship exchange; it does not run Relevo or a model. Say so wherever the GIF is shown.
# The person's lines are black blocks (reverse video): the circle of the logo is black while a person holds the baton.
#
# Record it (needs vhs and ffmpeg):
#   vhs docs/brand/demo/flow-demo.tape
# The GIF is written next to the logo animation. This is the one for the light theme; the one for the dark theme
# is the same recording with its colours inverted:
#   cd docs/brand/animation && ffmpeg -y -i relevo-flow-demo-black.gif -filter_complex "negate,split[a][b];[a]palettegen=reserve_transparent=0[p];[b][p]paletteuse=dither=none" -loop 0 relevo-flow-demo-white.gif

Output docs/brand/animation/relevo-flow-demo-black.gif

# Plain black on white, like the rest of the brand: no terminal colours.
Set Theme { "name": "Relevo", "black": "#000000", "red": "#000000", "green": "#000000", "yellow": "#000000", "blue": "#000000", "magenta": "#000000", "cyan": "#000000", "white": "#FFFFFF", "brightBlack": "#000000", "brightRed": "#000000", "brightGreen": "#000000", "brightYellow": "#000000", "brightBlue": "#000000", "brightMagenta": "#000000", "brightCyan": "#000000", "brightWhite": "#FFFFFF", "background": "#FFFFFF", "foreground": "#000000", "selection": "#DDDDDD", "cursor": "#000000" }
Set FontSize 20
Set Width 960
Set Height 720
Set Padding 30
Set WindowBar Rings
Set LineHeight 1.3
Set TypingSpeed 0
Set Framerate 24
Set PlaybackSpeed 1
Set CursorBlink false

Hide
Type "clear && bash docs/brand/demo/flow-demo.sh"
Enter
Show

# The script takes about 47 seconds; recording stops at 43, during its last pause.
Sleep 43s

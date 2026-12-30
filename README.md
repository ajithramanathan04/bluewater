# Bluewater

A living ocean behind Spotify. Everything is real 3D, drawn live on your computer, and it covers the whole app rather than one screen.

![A Spotify playlist with hammerheads swimming overhead](images/in-spotify.jpg)

![Bluewater in motion](images/demo.gif)

## Scenes

| | |
|---|---|
| ![Humpbacks](images/humpbacks.jpg) **Humpbacks**: a mother and her calf rise from the deep | ![Hammerheads](images/hammerheads.jpg) **Hammerheads**: a school passes overhead, seen from below |
| ![Manta rays](images/manta-rays.jpg) **Manta rays**: gliding under the sun, with the odd somersault | ![Dolphins](images/dolphins.jpg) **Dolphins**: a pod racing up to the light and back down |
| ![Orcas](images/orcas.jpg) **Orcas**: hunting in cold, near-black water | ![Bait ball](images/bait-ball.jpg) **Bait ball**: thousands of fish parting around sharks |
| ![Kelp forest](images/kelp-forest.jpg) **Kelp forest**: golden kelp with sharks between the stems | ![The deep](images/the-deep.jpg) **The deep**: glowing jellyfish at midnight |

Each scene has its own water colour, and Spotify's panels are tinted to match.

## Dive mode

A full-screen view where the song is the dive. You start with dolphins at the surface and sink past mantas, orcas, whales and hammerheads until only jellyfish are left. The depth gauge is also the seek bar.

| Key | Does |
|---|---|
| `Ctrl` + `Shift` + `D` | Open or close Dive mode |
| `Space` | Play or pause |
| `F` | Full screen |
| `Esc` | Back to Spotify |

You can also open it from the mask button in the top bar.

## Install

You need [Spicetify](https://spicetify.app) first.

**From Marketplace:** open Marketplace in Spotify, go to Themes, search for Bluewater and press install.

**By hand:** download this repository and copy `color.ini`, `user.css` and `theme.js` into a folder called `Bluewater` inside your Spicetify `Themes` folder:

- macOS and Linux: `~/.config/spicetify/Themes/Bluewater`
- Windows: `%appdata%\spicetify\Themes\Bluewater`

Then run:

```
spicetify config current_theme Bluewater color_scheme Bluewater inject_css 1 replace_colors 1 inject_theme_js 1
spicetify apply
```

## Options

Open your profile menu in Spotify and choose **Bluewater** to pick a scene, get a new scene for every song, pulse with the beat, or keep the water still.

## Performance

It runs at up to 60 frames a second while music plays, slows down when Spotify is in the background, and stops when the window is hidden. If your computer can't keep up, it lowers the frame rate first and then the sharpness. It respects your system's reduced motion setting. If it still feels heavy, turn off **Moving water**.

## Something looks wrong?

Choose **Copy theme report** in the Bluewater menu, then open an issue and paste it in with a screenshot and your Spotify version. Spotify updates can break themes, so include when it started.

## Privacy

Bluewater has no tracking and collects nothing. It reads the current track and its beat timing from Spotify to draw the animation, and Dive mode loads the cover art from Spotify's own image server. Your settings stay on your computer.

## Licence

Free for personal, non-commercial use under the [PolyForm Noncommercial License](LICENSE.md). Please ask before using it commercially.

Bluewater is an independent fan project. It is not made, endorsed or supported by Spotify, and changing the Spotify app is against Spotify's terms, so use it at your own risk.

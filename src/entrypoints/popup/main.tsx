import { render } from 'preact';

function Popup() {
  return <p>Better YT Playlists is running.</p>;
}

render(<Popup />, document.getElementById('app')!);

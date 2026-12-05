using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using Windows.Media.Control;

namespace DeskRemote.Helper
{
    /// <summary>
    /// What is playing, from the Windows media session (the player shown in the volume flyout):
    /// Spotify, browsers playing video or music, the Media Player app, VLC 4, and more.
    /// </summary>
    internal static class Track
    {
        static GlobalSystemMediaTransportControlsSessionManager manager;

        public static Dictionary<string, object> Current()
        {
            try
            {
                var t = Task.Run(CurrentAsync);
                return t.Wait(2500) ? t.Result : null;
            }
            catch (Exception) { return null; }
        }

        static async Task<Dictionary<string, object>> CurrentAsync()
        {
            if (manager == null) manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            var session = manager.GetCurrentSession();
            if (session == null) return null;
            var props = await session.TryGetMediaPropertiesAsync();
            var info = session.GetPlaybackInfo();
            var timeline = session.GetTimelineProperties();
            string state;
            switch (info.PlaybackStatus)
            {
                case GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing: state = "playing"; break;
                case GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused: state = "paused"; break;
                default: state = "stopped"; break;
            }
            var track = new Dictionary<string, object>
            {
                ["source"] = SourceName(session.SourceAppUserModelId),
                ["name"] = props?.Title ?? "",
                ["artist"] = props?.Artist ?? "",
                ["album"] = props?.AlbumTitle ?? "",
                ["state"] = state,
            };
            double duration = (timeline.EndTime - timeline.StartTime).TotalSeconds;
            if (duration > 0)
            {
                // Position is as of the last update; advance it while playing.
                double pos = timeline.Position.TotalSeconds;
                if (state == "playing") pos += (DateTimeOffset.Now - timeline.LastUpdatedTime).TotalSeconds;
                track["duration"] = Math.Round(duration, 1);
                track["position"] = Math.Round(Math.Min(Math.Max(pos, 0), duration), 1);
            }
            return track;
        }

        /// <summary>"Spotify.exe" → "Spotify", "Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic" → "Media Player".</summary>
        static string SourceName(string id)
        {
            if (string.IsNullOrEmpty(id)) return "Media";
            string s = id;
            int bang = s.IndexOf('!');
            if (bang >= 0) s = s.Substring(0, bang);
            int us = s.IndexOf('_');
            if (us > 0 && s.Contains(".")) s = s.Substring(0, us);
            if (s.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) s = Path.GetFileNameWithoutExtension(s);
            switch (s.ToLowerInvariant())
            {
                case "microsoft.zunemusic": case "microsoft.zunevideo": return "Media Player";
                case "chrome": return "Chrome";
                case "msedge": return "Edge";
                case "firefox": case "308046b0af4a39cb": return "Firefox";
                case "spotify": case "spotifyab.spotifymusic": return "Spotify";
                case "vlc": return "VLC";
            }
            int dot = s.LastIndexOf('.');
            if (dot >= 0 && dot < s.Length - 1) s = s.Substring(dot + 1);
            return s.Length > 0 ? char.ToUpperInvariant(s[0]) + s.Substring(1) : "Media";
        }
    }
}

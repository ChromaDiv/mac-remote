using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Windows.Forms;

namespace DeskRemote.Helper
{
    /// <summary>Clipboard (text and images) and screenshots of the main display.</summary>
    internal static class Desktop
    {
        public static Dictionary<string, object> ClipboardGet()
        {
            var d = new Dictionary<string, object>();
            Retry(() =>
            {
                if (Clipboard.ContainsText()) d["text"] = Clipboard.GetText();
                if (Clipboard.ContainsImage())
                {
                    using (var img = Clipboard.GetImage())
                    using (var ms = new MemoryStream())
                    {
                        img.Save(ms, ImageFormat.Png);
                        d["imagePng"] = Convert.ToBase64String(ms.ToArray());
                    }
                }
            });
            return d;
        }

        public static string ClipboardSet(string text, string imagePng)
        {
            try
            {
                if (!string.IsNullOrEmpty(imagePng))
                {
                    var bytes = Convert.FromBase64String(imagePng);
                    using (var ms = new MemoryStream(bytes))
                    using (var img = Image.FromStream(ms))
                    {
                        var copy = new Bitmap(img);
                        Retry(() => Clipboard.SetImage(copy));
                    }
                }
                else
                {
                    Retry(() => { if (string.IsNullOrEmpty(text)) Clipboard.Clear(); else Clipboard.SetText(text); });
                }
                return null;
            }
            catch (Exception e) { return "Couldn't set the clipboard: " + e.Message; }
        }

        /// <summary>Another app may hold the clipboard open for a moment.</summary>
        static void Retry(Action a)
        {
            for (int i = 0; ; i++)
            {
                try { a(); return; }
                catch (System.Runtime.InteropServices.ExternalException) when (i < 5) { System.Threading.Thread.Sleep(40); }
            }
        }

        public static Dictionary<string, object> Capture(int maxWidth, double quality)
        {
            var bounds = System.Windows.Forms.Screen.PrimaryScreen.Bounds;
            using (var full = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format24bppRgb))
            {
                using (var g = Graphics.FromImage(full))
                    g.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bounds.Size, CopyPixelOperation.SourceCopy);

                double scale = Math.Min(1.0, (double)maxWidth / bounds.Width);
                int w = Math.Max(1, (int)Math.Round(bounds.Width * scale)), h = Math.Max(1, (int)Math.Round(bounds.Height * scale));
                using (var small = new Bitmap(w, h, PixelFormat.Format24bppRgb))
                {
                    using (var g = Graphics.FromImage(small))
                    {
                        g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                        g.DrawImage(full, 0, 0, w, h);
                    }
                    var codec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
                    using (var p = new EncoderParameters(1))
                    using (var ms = new MemoryStream())
                    {
                        p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)Math.Round(quality * 100));
                        small.Save(ms, codec, p);
                        return new Dictionary<string, object>
                        {
                            ["jpeg"] = Convert.ToBase64String(ms.ToArray()),
                            ["width"] = w,
                            ["height"] = h,
                        };
                    }
                }
            }
        }
    }
}

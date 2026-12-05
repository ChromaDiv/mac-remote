using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using QRCoder;

namespace DeskRemote
{
    /// <summary>
    /// The one window a new user needs: scan the QR code with the phone, done. Also a new pairing
    /// code, the pairing link, and start at sign-in.
    /// </summary>
    internal sealed class SetupForm : Form
    {
        static readonly Color Bg = Color.FromArgb(17, 18, 22);
        static readonly Color Card = Color.FromArgb(30, 32, 38);
        static readonly Color Fg = Color.FromArgb(242, 243, 247);
        static readonly Color Fg2 = Color.FromArgb(150, 154, 166);
        static readonly Color Accent = Color.FromArgb(10, 132, 255);
        static readonly Color Ok = Color.FromArgb(48, 209, 88);
        static readonly Color Warn = Color.FromArgb(255, 159, 10);

        readonly PictureBox qr;
        readonly Label status, qrHint;
        readonly Panel dot;
        readonly CheckBox login;
        string shownUrl;

        public SetupForm(Action newCode, Action copyLink)
        {
            Text = "Desk Remote";
            Icon = TrayApp.AppIcon(new Size(32, 32));
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            AutoScaleDimensions = new SizeF(96f, 96f);
            ClientSize = new Size(420, 640);
            BackColor = Bg;
            ForeColor = Fg;
            Font = new Font("Segoe UI", 10f);
            ShowInTaskbar = true;

            var title = new Label { Text = "Desk Remote", Font = new Font("Segoe UI Semibold", 22f), AutoSize = true, Location = new Point(28, 24) };
            var by = new Label { Text = "by ChromaDiv", Font = new Font("Segoe UI Semibold", 10f), ForeColor = Fg2, AutoSize = true, Location = new Point(28 + title.PreferredWidth + 2, 42) };
            var subtitle = new Label { Text = "Control this PC from your iPhone or Android phone.", ForeColor = Fg2, AutoSize = true, Location = new Point(30, 70) };

            dot = new Panel { Size = new Size(10, 10), Location = new Point(32, 108), BackColor = Warn };
            dot.Paint += (s, e) => { e.Graphics.SmoothingMode = SmoothingMode.AntiAlias; e.Graphics.Clear(Bg); using (var b = new SolidBrush(dot.Tag is Color c ? c : Warn)) e.Graphics.FillEllipse(b, 0, 0, 9, 9); };
            status = new Label { Text = "Starting…", ForeColor = Fg2, AutoSize = true, Location = new Point(48, 101) };

            var card = new RoundedPanel { Location = new Point(24, 138), Size = new Size(372, 400), BackColor = Card, Radius = 22 };
            var step = new Label { Text = "Connect your phone", Font = new Font("Segoe UI Semibold", 13f), AutoSize = true, Location = new Point(20, 16), BackColor = Card };
            qr = new PictureBox { Location = new Point(76, 54), Size = new Size(220, 220), SizeMode = PictureBoxSizeMode.Zoom, BackColor = Color.White };
            qrHint = new Label
            {
                Text = "Scan with your phone's camera.\niPhone: in Safari tap Share → Add to Home Screen.\nAndroid: in Chrome tap Install app.\nThen open Desk Remote and tap Scan QR code.",
                ForeColor = Fg2, BackColor = Card, Location = new Point(20, 286), Size = new Size(332, 84), TextAlign = ContentAlignment.TopCenter,
            };
            card.Controls.AddRange(new Control[] { step, qr, qrHint });

            var copy = MakeButton("Copy link", false);
            copy.Location = new Point(24, 556);
            copy.Click += (s, e) => copyLink();
            var rotate = MakeButton("New pairing code", false);
            rotate.Location = new Point(212, 556);
            rotate.Click += (s, e) =>
            {
                if (MessageBox.Show(this, "Make a new pairing code? Phones paired with the old one will need to scan again.", "Desk Remote", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) == DialogResult.OK)
                {
                    shownUrl = null;
                    qr.Image = null;
                    newCode();
                }
            };

            login = new CheckBox { Text = "Start Desk Remote when I sign in", AutoSize = true, Location = new Point(26, 606), ForeColor = Fg2, Checked = Settings.StartAtLogin };
            login.CheckedChanged += (s, e) => Settings.StartAtLogin = login.Checked;

            Controls.AddRange(new Control[] { title, by, subtitle, dot, status, card, copy, rotate, login });
        }

        static Button MakeButton(string text, bool primary)
        {
            var b = new Button
            {
                Text = text,
                Size = new Size(184, 40),
                FlatStyle = FlatStyle.Flat,
                BackColor = primary ? Accent : Card,
                ForeColor = Fg,
                Font = new Font("Segoe UI Semibold", 10f),
                Cursor = Cursors.Hand,
            };
            b.FlatAppearance.BorderSize = 0;
            b.FlatAppearance.MouseOverBackColor = primary ? Color.FromArgb(40, 150, 255) : Color.FromArgb(44, 47, 56);
            return b;
        }

        public void ShowState(AgentProcess.State s, string text)
        {
            status.Text = text;
            var color = s.Phone != null || s.Relay == AgentProcess.RelayState.Online ? Ok : Warn;
            dot.Tag = color;
            dot.Invalidate();
            if (!string.IsNullOrEmpty(s.PairingUrl) && s.PairingUrl != shownUrl)
            {
                shownUrl = s.PairingUrl;
                qr.Image = MakeQr(s.PairingUrl);
            }
            login.Checked = Settings.StartAtLogin;
        }

        static Bitmap MakeQr(string text)
        {
            using (var gen = new QRCodeGenerator())
            using (var data = gen.CreateQrCode(text, QRCodeGenerator.ECCLevel.M))
            using (var code = new QRCode(data))
                return code.GetGraphic(8, Color.Black, Color.White, true);
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // Closing the window keeps the app running in the tray.
            if (e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); }
            base.OnFormClosing(e);
        }

        /// <summary>A panel with rounded corners.</summary>
        sealed class RoundedPanel : Panel
        {
            public int Radius = 16;

            protected override void OnResize(EventArgs e)
            {
                base.OnResize(e);
                using (var path = Rounded(new Rectangle(0, 0, Width, Height), Radius)) Region = new Region(path);
            }

            static GraphicsPath Rounded(Rectangle r, int radius)
            {
                int d = radius * 2;
                var p = new GraphicsPath();
                p.AddArc(r.Left, r.Top, d, d, 180, 90);
                p.AddArc(r.Right - d, r.Top, d, d, 270, 90);
                p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
                p.AddArc(r.Left, r.Bottom - d, d, d, 90, 90);
                p.CloseFigure();
                return p;
            }
        }
    }
}

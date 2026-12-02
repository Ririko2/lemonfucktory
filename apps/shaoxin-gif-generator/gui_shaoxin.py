import tkinter as tk
from tkinter import filedialog, messagebox
import threading
from pathlib import Path
import gen_shaoxin  # Import existing core logic

class ShaoxinApp:
    def __init__(self, root):
        self.root = root
        self.root.title("烧心表情包生成器")
        self.root.geometry("500x400")
        
        # UI Elements
        tk.Label(root, text="请输入表情文案 (支持 \\n 换行):", font=("Arial", 12)).pack(pady=10)
        self.text_entry = tk.Text(root, height=6, width=45, font=("Arial", 12))
        self.text_entry.pack(pady=10)
        
        self.btn_gen = tk.Button(root, text="生成表情包", command=self.start_generation, font=("Arial", 14), height=2)
        self.btn_gen.pack(pady=10, fill=tk.X, padx=20)
        
        self.status = tk.Label(root, text="准备就绪", fg="blue", font=("Arial", 10))
        self.status.pack(pady=10)
        
        # Core config
        self.font_path, self.font_index = gen_shaoxin.find_default_font()
        self.fill_rgb = (255, 0, 0)
        self.outline_rgb = (255, 255, 255)

    def start_generation(self):
        text = self.text_entry.get("1.0", tk.END).strip()
        if not text:
            messagebox.showwarning("提示", "请输入文案")
            return
            
        out_dir = filedialog.askdirectory(title="选择保存位置")
        if not out_dir:
            return
            
        self.btn_gen.config(state=tk.DISABLED)
        self.status.config(text="正在生成...", fg="green")
        
        threading.Thread(target=self.generate, args=(text, Path(out_dir))).start()

    def generate(self, text, out_dir):
        try:
            fname = f"{gen_shaoxin.safe_filename(text)}.gif"
            out_path = out_dir / fname
            gen_shaoxin.generate_shaoxin_gif(
                text=text,
                out_path=out_path,
                font_path=self.font_path,
                font_index=self.font_index,
                fill_rgb=self.fill_rgb,
                outline_rgb=self.outline_rgb
            )
            self.root.after(0, lambda: self.finish("成功！已保存至: " + str(out_path)))
        except Exception as e:
            self.root.after(0, lambda: self.finish(f"错误: {e}", True))

    def finish(self, msg, is_err=False):
        self.btn_gen.config(state=tk.NORMAL)
        self.status.config(text=msg, fg="red" if is_err else "blue")
        if not is_err: messagebox.showinfo("完成", msg)

if __name__ == "__main__":
    root = tk.Tk()
    app = ShaoxinApp(root)
    root.mainloop()

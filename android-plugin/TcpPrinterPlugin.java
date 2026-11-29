package com.cafe.pos;

import android.util.Base64;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;

/** يرسل بايتات ESC/POS خام إلى الطابعة عبر TCP (المنفذ 9100). */
@CapacitorPlugin(name = "TcpPrinter")
public class TcpPrinterPlugin extends Plugin {

    @PluginMethod
    public void print(final PluginCall call) {
        final String host = call.getString("host");
        final int port = call.getInt("port", 9100);
        final String data = call.getString("data");

        if (host == null || host.isEmpty() || data == null || data.isEmpty()) {
            call.reject("host و data مطلوبان");
            return;
        }

        new Thread(() -> {
            try {
                byte[] bytes = Base64.decode(data, Base64.DEFAULT);
                try (Socket socket = new Socket()) {
                    socket.connect(new InetSocketAddress(host, port), 3000);
                    socket.setSoTimeout(5000);
                    OutputStream out = socket.getOutputStream();
                    out.write(bytes);
                    out.flush();
                    Thread.sleep(300); // نترك الطابعة تستلم آخر البيانات قبل الإغلاق
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("تعذر الاتصال بالطابعة: " + e.getMessage());
            }
        }).start();
    }
}
package com.cafe.pos;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TcpPrinterPlugin.class); // يجب قبل super.onCreate
        super.onCreate(savedInstanceState);
    }
}
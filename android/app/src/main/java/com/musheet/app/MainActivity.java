package com.musheet.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Local plugins must be registered before the bridge starts in super.onCreate.
        registerPlugin(SharedFileInboxPlugin.class);
        super.onCreate(savedInstanceState);
        getBridge().setWebViewClient(new ServerRequestWebViewClient(getBridge()));
        EdgeToEdge.enable(this);
    }
}

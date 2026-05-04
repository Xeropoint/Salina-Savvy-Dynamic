package com.salinahm

import android.content.Context
import android.util.Log
import android.webkit.JavascriptInterface

/**
 * Bridge exposed to the WebView as window.Android.
 * The JS side calls Android.getData() / setData(json) for persistence.
 * On every save, we also kick the widget to refresh.
 */
class AppDataBridge(private val context: Context) {

    @JavascriptInterface
    fun getData(): String = try {
        UserData.loadJson(context)
    } catch (t: Throwable) {
        Log.e(TAG, "getData failed", t); "{}"
    }

    @JavascriptInterface
    fun setData(json: String) {
        try {
            UserData.saveJson(context, json)
            // Fire widget refresh so the home-screen widget picks up changes immediately.
            WidgetUpdater.requestRefresh(context)
        } catch (t: Throwable) {
            Log.e(TAG, "setData failed", t)
        }
    }

    @JavascriptInterface
    fun isAvailable(): Boolean = true

    @JavascriptInterface
    fun appVersion(): String = "2.0.0"

    companion object { private const val TAG = "SalinaBridge" }
}

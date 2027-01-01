# Certificates that some public services forget to send. Since 28 December 2026
# geoservices.wallonie.be (every Walloon layer, the cadastre, the relief) sends
# its own certificate without the intermediate that signed it: browsers fetch
# the missing one by themselves, OpenSSL refuses the connection.
#
# The intermediates in config/certificates complete the chain. Verification
# stays on and trust does not widen: a chain must still end at a root of the
# system's store. A file can go once its service sends a full chain again.
store = OpenSSL::X509::Store.new
store.set_default_paths
Rails.root.glob("config/certificates/*.pem").each { |path| store.add_file(path.to_s) }

Faraday.default_connection_options.ssl.cert_store = store

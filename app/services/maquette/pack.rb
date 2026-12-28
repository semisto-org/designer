module Maquette
  # All the tiles of a model end to end in one file, with an index of where
  # each one is: one object to store, a short read to serve any of them.
  class Pack
    attr_reader :index

    def initialize(path)
      @path = path
      @file = File.open(path, "wb")
      @index = {}
      @position = 0
    end

    # `key`: "ground/15/16755/11012".
    def add(key, bytes)
      @file.write(bytes)
      @index[key] = [ @position, bytes.bytesize ]
      @position += bytes.bytesize
    end

    def close
      @file.close
      self
    end

    def path = @path
    def size = @position
  end
end
